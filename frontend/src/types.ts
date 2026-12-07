export interface UserProfile {
  name: string;
  email: string;
  source_filename?: string;
  attach_filename?: string;
  from_resume: {
    school: string;
    degree: string;
    graduation_year: string;
    cgpa?: string;
    past_companies: string[];
    skills: string[];
    highlights: string[];
  };
  from_answers: {
    hometown: string;
    outside_work: string;
    interests: string[];
  };
  raw_text?: string;
}

export interface FounderExperience {
  role: string;
  company: string;
  period: string;
  highlight: string;
}

export interface RankedFounder {
  id: string;
  rank: number;
  founder_name: string;
  role: string;
  company: string;
  domain: string;
  location: string;
  sector: string;
  stage: string;
  founded_year: number;
  website: string;
  education: {
    school: string;
    degree: string;
    period: string;
  };
  experience: FounderExperience[];
  tech_stack: string[];
  interests: string[];
  why_work_here: string;
  recent_signal: string;
  hometown_or_hub: string;
  match_score: number;
  primary_connection: string;
  shared_connections: string[];
  matched_skills: string[];
  relevance_reason: string;
}

export interface EmailVerification {
  domain: string;
  mx_verified: boolean;
  mx_hosts: string[];
  mx_provider: string;
  spf_present: boolean;
  confidence: string;
  note: string;
  likely_email: string;
  candidates: string[];
}

export interface OutreachItem {
  id: number;
  startup_id: string;
  founder_name: string;
  company: string;
  role: string;
  inferred_email: string;
  test_recipient: string;
  subject: string;
  body: string;
  status: string;
  delivery_mode: string;
  eml_path?: string;
  preview_url?: string;
  notes: string;
  created_at: string;
  updated_at: string;
}
