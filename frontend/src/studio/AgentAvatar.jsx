'use client';
import { AGENTS } from './model.mjs';
// Friendly executive portrait card — clear visual identity for every department.
export default function AgentAvatar({agent,caption='Department executive'}) {
 const visualRole = agent === 'strategy' ? 'ceo' : agent;
 const meta = AGENTS.find(a => a.id === visualRole);
 const src = meta?.avatar || `/agents/${visualRole}.jpg`;
 return (
  <figure className="agent-presence" data-role={visualRole} style={{'--agent-color': meta?.color || 'var(--app-accent)'}}>
   <img src={src} alt={`${meta?.label || agent.toUpperCase()} executive portrait`} className="agent-presence-portrait"/>
   <figcaption>{caption}</figcaption>
  </figure>
 );
}
