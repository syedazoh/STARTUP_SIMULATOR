export type PostIdea = {
  idea_number: number;
  angle: string;
  platform: 'instagram' | 'facebook';
  hook: string;
  caption: string;
  hashtags: string[];
  audience: string;
  visual_brief: string;
  rationale: string;
};

export type Recommendation = {
  plan_id: string;
  origin: string;
  proposed_by: string;
  status: string;
  revision: number;
  goal: string;
  task_ids: string[];
  created_at: string;
  recommendation: {
    what: string;
    why_now: string;
    decision_needed: string;
    hook?: string;
    caption_a?: string;
    caption_b?: string;
    selected_caption?: 'a' | 'b';
    hashtags?: string[];
    visual_brief?: string;
    audience?: string;
    rationale?: string;
    promotion_budget?: number;
    platform?: 'instagram' | 'facebook';
    post_ideas?: PostIdea[];
    simulation_only?: boolean;
  };
  evidence: {
    available_simulated_units: number;
    workload: Record<string, number>;
    loaded_tasks: number;
    pending_owner: number;
    as_of: string;
  };
  contributions: { agent: string; basis: string; text: string }[];
  feedback: { text: string; decision: string; revision: number }[];
  ceo_decision?: { decision: string; reason: string; basis: string } | null;
};
