"use client";
import AgentAvatar from '../../frontend/src/studio/AgentAvatar';
export default function Avatar({agent,caption}:{agent:string;caption?:string}){return <AgentAvatar agent={agent} caption={caption}/>}
