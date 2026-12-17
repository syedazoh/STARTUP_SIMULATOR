"""MongoDB connection management with an in-memory fallback.

The app is designed around MongoDB persistence (snapshots, decision logs, run
summaries).  When MongoDB is not reachable (e.g. local dev without a running
``mongod``), the routes that touch the database would otherwise crash with a
``ServerSelectionTimeoutError``.

To keep the simulator usable without MongoDB, ``connect_to_mongo()`` probes the
server and, if it is unavailable, installs a lightweight in-memory store that
implements the small subset of the Motor/pymongo API the routes use:

- ``db[collection].insert_one(doc)`` / ``insert_many(docs)``
- ``db[collection].update_one(filter, update)`` (``$set``)
- ``db[collection].delete_one(filter)``
- ``db[collection].find(query).sort(field, -1).limit(n).to_list(n)``

This keeps all existing route code unchanged while allowing the platform to run
with or without a database.
"""
import logging
from copy import deepcopy
from types import SimpleNamespace
from pymongo.errors import DuplicateKeyError
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from ..config import settings

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# In-memory fallback implementation of the Motor API subset used by the app
# ---------------------------------------------------------------------------


class InMemoryCursor:
    """Async cursor supporting the chained API used by the routes."""

    def __init__(self, docs: List[Dict[str, Any]], sort_field: Optional[str], sort_dir: int):
        self._docs = docs
        if sort_field is not None:
            self._docs = sorted(
                self._docs,
                # Mongo treats missing fields like null for sorting. Keep
                # manual events (tick=None) without comparing None to numbers.
                key=lambda d: (d.get(sort_field) is not None, d.get(sort_field)),
                reverse=(sort_dir == -1),
            )

    async def to_list(self, length: Optional[int] = None) -> List[Dict[str, Any]]:
        docs = deepcopy(self._docs)
        if length is not None:
            docs = docs[:length]
        return docs


class InMemoryCollection:
    """In-memory stand-in for a MongoDB collection."""

    def __init__(self, name: str):
        self.name = name
        self._docs: List[Dict[str, Any]] = []
        self._seq = 0

    async def insert_one(self, document: Dict[str, Any]) -> Any:
        doc = deepcopy(document)
        if "_id" not in doc:
            self._seq += 1
            doc["_id"] = self._seq
        if any(existing.get("_id") == doc["_id"] for existing in self._docs):
            raise DuplicateKeyError("Duplicate document id")
        self._docs.append(doc)
        return SimpleNamespace(inserted_id=doc["_id"])

    async def insert_many(self, documents: List[Dict[str, Any]]) -> None:
        for document in documents:
            await self.insert_one(document)

    @staticmethod
    def _set_nested(doc: Dict[str, Any], dotted_key: str, value: Any) -> None:
        parts = dotted_key.split(".")
        target = doc
        for part in parts[:-1]:
            if part not in target or not isinstance(target[part], dict):
                target[part] = {}
            target = target[part]
        target[parts[-1]] = deepcopy(value)

    @staticmethod
    def _unset_nested(doc: Dict[str, Any], dotted_key: str) -> None:
        parts = dotted_key.split(".")
        target = doc
        for part in parts[:-1]:
            if not isinstance(target, dict) or part not in target:
                return
            target = target[part]
        if isinstance(target, dict):
            target.pop(parts[-1], None)

    @staticmethod
    def _inc_nested(doc: Dict[str, Any], dotted_key: str, delta: Any) -> None:
        parts = dotted_key.split(".")
        target = doc
        for part in parts[:-1]:
            if part not in target or not isinstance(target[part], dict):
                target[part] = {}
            target = target[part]
        target[parts[-1]] = target.get(parts[-1], 0) + delta

    @staticmethod
    def _push_nested(doc: Dict[str, Any], dotted_key: str, value: Any) -> None:
        parts = dotted_key.split(".")
        target = doc
        for part in parts[:-1]:
            if part not in target or not isinstance(target[part], dict):
                target[part] = {}
            target = target[part]
        arr = target.setdefault(parts[-1], [])
        if isinstance(arr, list):
            arr.append(deepcopy(value))

    @classmethod
    def _apply_update(cls, doc: Dict[str, Any], update: Dict[str, Any], is_insert: bool = False) -> None:
        has_operators = any(k.startswith("$") for k in update)
        if not has_operators:
            doc.update(deepcopy(update))
            return
        if "$set" in update:
            for k, v in update["$set"].items():
                if "." in k:
                    cls._set_nested(doc, k, v)
                else:
                    doc[k] = deepcopy(v)
        if is_insert and "$setOnInsert" in update:
            for k, v in update["$setOnInsert"].items():
                if "." in k:
                    cls._set_nested(doc, k, v)
                else:
                    doc[k] = deepcopy(v)
        if "$inc" in update:
            for k, v in update["$inc"].items():
                if "." in k:
                    cls._inc_nested(doc, k, v)
                else:
                    doc[k] = doc.get(k, 0) + v
        if "$unset" in update:
            for k in update["$unset"]:
                if "." in k:
                    cls._unset_nested(doc, k)
                else:
                    doc.pop(k, None)
        if "$push" in update:
            for k, v in update["$push"].items():
                if "." in k:
                    cls._push_nested(doc, k, v)
                else:
                    arr = doc.setdefault(k, [])
                    if isinstance(arr, list):
                        arr.append(deepcopy(v))

    @staticmethod
    def _seed_from_query(query: Dict[str, Any]) -> Dict[str, Any]:
        seeded: Dict[str, Any] = {}
        for k, v in query.items():
            if k.startswith("$"):
                continue
            if isinstance(v, dict) and any(op.startswith("$") for op in v):
                continue
            if "." in k:
                InMemoryCollection._set_nested(seeded, k, v)
            else:
                seeded[k] = deepcopy(v)
        return seeded

    async def update_one(
        self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False
    ) -> Any:
        matched = self._find(query)
        if not matched:
            if upsert:
                new_doc = self._seed_from_query(query)
                self._apply_update(new_doc, update, is_insert=True)
                res = await self.insert_one(new_doc)
                return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=res.inserted_id)
            return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=None)
        self._apply_update(matched[0], update, is_insert=False)
        return SimpleNamespace(matched_count=1, modified_count=1, upserted_id=None)

    async def update_many(
        self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False
    ) -> Any:
        matched = self._find(query)
        if not matched:
            if upsert:
                new_doc = self._seed_from_query(query)
                self._apply_update(new_doc, update, is_insert=True)
                res = await self.insert_one(new_doc)
                return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=res.inserted_id)
            return SimpleNamespace(matched_count=0, modified_count=0, upserted_id=None)
        for doc in matched:
            self._apply_update(doc, update, is_insert=False)
        return SimpleNamespace(matched_count=len(matched), modified_count=len(matched), upserted_id=None)

    async def delete_one(self, query: Dict[str, Any]) -> None:
        matched = self._find(query)
        if matched:
            self._docs.remove(matched[0])

    async def count_documents(self, query):
        return len(self._find(query))

    async def delete_many(self, query):
        matches = self._find(query)
        for doc in matches:
            self._docs.remove(doc)
        return SimpleNamespace(deleted_count=len(matches))

    async def find_one(
        self,
        query: Optional[Dict[str, Any]] = None,
        *args: Any,
        sort: Optional[List[tuple]] = None,
        **kwargs: Any,
    ) -> Optional[Dict[str, Any]]:
        builder = self.find(query or {})
        if sort:
            for field, direction in reversed(sort):
                builder = builder.sort(field, direction)
        results = await builder.to_list(length=1)
        return results[0] if results else None

    async def find_one_and_update(self, query, update, return_document=False):
        # No await between matching and writing: atomic within this dev process.
        matches = self._find(query)
        if not matches:
            return None
        before = deepcopy(matches[0])
        self._apply_update(matches[0], update, is_insert=False)
        return deepcopy(matches[0]) if return_document else before

    @classmethod
    def _extract_values(cls, obj: Any, parts: List[str]) -> List[Any]:
        if not parts:
            return [obj]
        head, tail = parts[0], parts[1:]
        if isinstance(obj, list):
            values: List[Any] = []
            for item in obj:
                values.extend(cls._extract_values(item, parts))
            return values
        if isinstance(obj, dict) and head in obj:
            return cls._extract_values(obj[head], tail)
        return []

    @classmethod
    def _matches_operator(cls, values: List[Any], exists: bool, op: str, expected: Any) -> bool:
        if op == "$exists":
            return exists == bool(expected)
        if op == "$in":
            return any(
                v in expected or (isinstance(v, list) and any(item in expected for item in v))
                for v in values
            )
        if op == "$nin":
            return all(
                v not in expected and not (isinstance(v, list) and any(item in expected for item in v))
                for v in values
            )
        if op == "$ne":
            return all(v != expected for v in values) if exists else expected is not None
        if op == "$gte":
            return any(v is not None and v >= expected for v in values)
        if op == "$gt":
            return any(v is not None and v > expected for v in values)
        if op == "$lte":
            return any(v is not None and v <= expected for v in values)
        if op == "$lt":
            return any(v is not None and v < expected for v in values)
        raise NotImplementedError(f"Unsupported fallback operator: {op}")

    @classmethod
    def _matches_doc(cls, doc: Dict[str, Any], query: Dict[str, Any]) -> bool:
        for key, expected in query.items():
            if key == "$or":
                if not any(cls._matches_doc(doc, sub) for sub in expected):
                    return False
                continue
            if key == "$and":
                if not all(cls._matches_doc(doc, sub) for sub in expected):
                    return False
                continue
            parts = key.split(".")
            values = cls._extract_values(doc, parts)
            exists = len(values) > 0
            if isinstance(expected, dict) and any(k.startswith("$") for k in expected):
                for op, value in expected.items():
                    if not cls._matches_operator(values, exists, op, value):
                        return False
            else:
                if not exists:
                    if expected is not None:
                        return False
                elif not any(
                    v == expected
                    or (isinstance(v, list) and not isinstance(expected, list) and expected in v)
                    for v in values
                ):
                    return False
        return True

    def _find(self, query: Dict[str, Any]) -> List[Dict[str, Any]]:
        return [doc for doc in self._docs if self._matches_doc(doc, query)]

    def find(self, query: Optional[Dict[str, Any]] = None) -> "InMemoryQueryBuilder":
        return InMemoryQueryBuilder(self, query or {})


class InMemoryQueryBuilder:
    """Chainable query builder: ``find(...).sort(...).limit(...)``."""

    def __init__(self, collection: InMemoryCollection, query: Dict[str, Any]):
        self._collection = collection
        self._query = query
        self._sort_field: Optional[str] = None
        self._sort_dir = 1

    def sort(self, field: str, direction: int = 1) -> "InMemoryQueryBuilder":
        self._sort_field = field
        self._sort_dir = direction
        return self

    def limit(self, n: int) -> "InMemoryQueryBuilder":
        self._limit = n
        return self

    def _build_cursor(self) -> InMemoryCursor:
        docs = self._collection._find(self._query)
        cursor = InMemoryCursor(docs, self._sort_field, self._sort_dir)
        return cursor

    async def to_list(self, length: Optional[int] = None) -> List[Dict[str, Any]]:
        cursor = self._build_cursor()
        limit = length if length is not None else getattr(self, "_limit", None)
        return await cursor.to_list(length=limit)

    def __getattr__(self, item: str) -> Any:
        # Other cursor methods (e.g. sort/limit combos) fall back to the cursor.
        cursor = self._build_cursor()
        return getattr(cursor, item)


class InMemoryDatabase:
    """In-memory stand-in for an AsyncIOMotorDatabase."""

    def __init__(self) -> None:
        self._collections: Dict[str, InMemoryCollection] = {}

    def __getitem__(self, name: str) -> InMemoryCollection:
        if name not in self._collections:
            self._collections[name] = InMemoryCollection(name)
        return self._collections[name]

    async def close(self) -> None:
        self._collections.clear()


# ---------------------------------------------------------------------------
# Connection lifecycle
# ---------------------------------------------------------------------------


class MongoDB:
    client: Optional[AsyncIOMotorClient] = None
    db: Any = None


mongodb = MongoDB()


async def connect_to_mongo() -> None:
    """Connect to MongoDB, falling back to an in-memory store when unavailable."""
    try:
        client = AsyncIOMotorClient(settings.mongodb_url, serverSelectionTimeoutMS=2000)
        # Force a round-trip so an unreachable server fails fast and we fall back.
        await client.admin.command("ping")
    except Exception as exc:
        if not settings.debug:
            raise RuntimeError("MongoDB is required in production") from exc
        logger.warning(
            "MongoDB unavailable; using in-memory fallback. "
            "Data will NOT persist across restarts.",
        )
        mongodb.client = None
        mongodb.db = InMemoryDatabase()
        return

    mongodb.client = client
    mongodb.db = client[settings.mongodb_db_name]


async def close_mongo_connection() -> None:
    if mongodb.client is not None:
        mongodb.client.close()
    if isinstance(mongodb.db, InMemoryDatabase):
        await mongodb.db.close()
    mongodb.db = None


def get_database() -> Any:
    if mongodb.db is None:
        raise RuntimeError("MongoDB is not connected. Call connect_to_mongo() first.")
    return mongodb.db


async def ping_mongo() -> bool:
    if mongodb.client is None:
        return False
    try:
        await mongodb.client.admin.command("ping")
        return True
    except Exception:
        return False

