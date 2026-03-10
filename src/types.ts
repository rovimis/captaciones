export interface User {
  id: number;
  username: string;
  is_admin?: boolean;
  is_approved?: boolean;
  color?: string;
}

export interface Capture {
  id: number;
  user_id: number;
  creator_name: string;
  creator_color?: string;
  platform: string;
  ad_reference: string;
  ad_link: string;
  owner_name: string;
  owner_phone: string;
  contact_method: string;
  ad_creation_date: string;
  contact_date: string;
  observations: string;
  follow_up_1: string;
  follow_up_2: string;
  is_duplicate: boolean;
  is_captured: boolean;
  do_not_disturb: boolean;
  created_at: string;
}
