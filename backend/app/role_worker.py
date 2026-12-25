"""Independent analysis worker. Never constructs an AgentRegistry or executes tasks."""
import argparse
import asyncio
import time
import socket
from motor.motor_asyncio import AsyncIOMotorClient
from .config import settings
from .models.distributed_schemas import ROLES
from .services.distributed import run_once

ROLE_WAKEUP_KEY = 'startup:role-job-wakeup'
COORDINATOR_WAKEUP_KEY = 'startup:job-wakeup'


async def _push_wakeup(key: str) -> None:
    if not settings.redis_url:
        return
    try:
        from redis.asyncio import Redis

        async with Redis.from_url(
            settings.redis_url, socket_connect_timeout=1, socket_timeout=1
        ) as redis:
            await redis.rpush(key, '1')
            await redis.ltrim(key, -16, -1)
    except Exception:
        pass


async def _wait_wakeup(timeout: int = 1) -> None:
    if settings.redis_url:
        try:
            from redis.asyncio import Redis

            async with Redis.from_url(
                settings.redis_url, socket_connect_timeout=1, socket_timeout=timeout + 1
            ) as redis:
                await redis.blpop(ROLE_WAKEUP_KEY, timeout=timeout)
            return
        except Exception:
            pass
    await asyncio.sleep(timeout)


async def serve(role, once=False, healthcheck=False):
    client = AsyncIOMotorClient(settings.mongodb_url, serverSelectionTimeoutMS=5000)
    try:
        await client.admin.command('ping')  # No volatile fallback for workers.
        db = client[settings.mongodb_db_name]
        worker_id = socket.gethostname()
        if healthcheck:
            health = await db['role_worker_health'].find_one({'_id': worker_id})
            if not health or time.time() - health['heartbeat_ts'] > 60:
                raise RuntimeError('Worker heartbeat is stale')
            return
        target_roles = list(ROLES) if role == 'all' else [role]
        while True:
            now = time.time()
            await db['role_worker_health'].update_one(
                {'_id': worker_id},
                {'$set': {'role': role, 'roles': target_roles, 'heartbeat_ts': now}},
                upsert=True,
            )
            worked_any = False
            for r in target_roles:
                worked = await run_once(db, r)
                if worked:
                    worked_any = True
                    await _push_wakeup(COORDINATOR_WAKEUP_KEY)
            if once:
                return
            if not worked_any:
                await _wait_wakeup(timeout=1)
    finally:
        client.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--role', choices=[*ROLES, 'all'])
    parser.add_argument('--healthcheck', action='store_true')
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    if not args.healthcheck and not args.role:
        parser.error('--role is required unless --healthcheck is used')
    asyncio.run(serve(args.role, args.once, args.healthcheck))
