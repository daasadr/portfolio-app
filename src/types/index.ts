// TypeScript typy pro Directus kolekce

export interface Student {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email?: string;
  avatar?: string;
  date_of_birth?: string;
  is_teacher?: boolean;
  /** parent account — sees "My children" */
  is_parent?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentConnection {
  id: number;
  teacher_id: number;
  student_id: number;
  status: 'pending' | 'accepted';
  created_at: string;
  teacher?: { id: number; first_name: string; last_name: string };
  student?: { id: number; first_name: string; last_name: string };
}

export interface PersonalGoal {
  id: string;
  student_id: string;
  title: string;
  description?: string;
  goal_type: 'short_term' | 'long_term' | 'lifelong';
  completed: boolean;
  target_date?: string;
  completed_date?: string;
  created_at: string;
  updated_at: string;
}

export interface Dream {
  id: string;
  student_id: string;
  title: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: number; // auto-increment integer
  student_id: string;
  name: string;
  parent_category_id?: number;
  is_predefined: boolean;
  sort_order: number;
  background?: string; // CSS color, gradient or /images/backgrounds/xxx.webp
  created_at: string;
}

export interface PageTemplate {
  id: string;
  name: string;
  description?: string;
  template_type: 'free_form' | 'work_sheet' | 'project' | 'reflection';
  structure_schema?: any;
  is_active: boolean;
}

export interface PortfolioPage {
  id: string;
  student_id: string;
  title: string;
  template_id?: string;
  category_id?: number; // references categories.id (integer)
  content?: string;
  attachments?: Array<{ id: string; name: string; type: string }>;
  structured_data?: any;
  /** see src/lib/visibility.ts — 'shared' means "anyone with the link" */
  visibility: 'private' | 'teachers' | 'friends' | 'selected' | 'shared';
  created_at: string;
  updated_at: string;
}

export interface CalendarEntry {
  id: string;
  student_id: string;
  date: string;
  title?: string;
  description?: string;
  entry_type: 'plan' | 'event' | 'goal_deadline' | 'reflection';
  related_goal_id?: string;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface SharedLink {
  id: string;
  student_id: string;
  share_token: string;
  share_type: 'full_portfolio' | 'category' | 'single_page';
  category_id?: string;
  page_id?: string;
  password_hash?: string;
  expires_at?: string;
  view_count: number;
  is_active: boolean;
  created_at: string;
}

export interface PortfolioPageFile {
  id: number;
  portfolio_pages_id: string;
  directus_files_id: string;
}

export interface DreamBoardItem {
  id: string;
  file_id: string;
  dream_id: number;
  student_id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  z_index: number;
  on_board: boolean;
}

export interface PageShare {
  id: number;
  page_id: string;
  from_id: number;
  to_id: number;
  date_created: string;
  page?: { id: string; title: string; content?: string; visibility: string; updated_at: string };
  from?: { id: number; first_name: string; last_name: string };
  to?: { id: number; first_name: string; last_name: string };
}

export interface Organisation {
  id: number;
  name: string;
  description?: string;
  created_by: number;
  date_created: string;
  member_count?: number;
  my_role?: 'admin' | 'member';
}

export interface Group {
  id: number;
  name: string;
  description?: string;
  organisation_id?: number;
  organisation_name?: string;
  created_by: number;
  date_created: string;
  member_count?: number;
  my_role?: 'admin' | 'member';
}

export interface OrganisationMember {
  id: number;
  organisation_id: number;
  student_id: number;
  role: 'admin' | 'member';
  date_created: string;
  student?: { id: number; first_name: string; last_name: string };
}

export interface GroupMember {
  id: number;
  group_id: number;
  student_id: number;
  role: 'admin' | 'member';
  date_created: string;
  student?: { id: number; first_name: string; last_name: string };
}

// Directus Schema interface
export interface ReadingDiaryEntry {
  id: number;
  student_id: number;
  title: string;
  author: string;
  summary: string | null;
  opinion: string | null;
  notes: string | null;
  share_with_teacher: boolean;
  date_created: string;
}

export interface Schema {
  students: Student[];
  personal_goals: PersonalGoal[];
  dreams: Dream[];
  categories: Category[];
  page_templates: PageTemplate[];
  portfolio_pages: PortfolioPage[];
  calendar_entries: CalendarEntry[];
  shared_links: SharedLink[];
  portfolio_pages_files: PortfolioPageFile[];
  student_connections: StudentConnection[];
  page_shares: PageShare[];
  organisations: Organisation[];
  groups: Group[];
  organisation_members: OrganisationMember[];
  group_members: GroupMember[];
  reading_diary: ReadingDiaryEntry[];
}

// Utility typy
export type GoalType = 'short_term' | 'long_term' | 'lifelong';
export type TemplateType = 'free_form' | 'work_sheet' | 'project' | 'reflection';
export type EntryType = 'plan' | 'event' | 'goal_deadline' | 'reflection';
export type ShareType = 'full_portfolio' | 'category' | 'single_page';
export type Visibility = 'private' | 'shared';

// Form typy
export interface CreateGoalForm {
  title: string;
  description?: string;
  goal_type: GoalType;
  target_date?: string;
}

export interface CreateDreamForm {
  title: string;
  description?: string;
}

export interface CreateCategoryForm {
  name: string;
  parent_category_id?: string;
}

export interface CreatePageForm {
  title: string;
  template_id?: string;
  category_id?: string;
  content?: string;
  structured_data?: any;
}

export interface CreateCalendarEntryForm {
  date: string;
  title?: string;
  description?: string;
  entry_type: EntryType;
  related_goal_id?: string;
}

export interface CreateSharedLinkForm {
  share_type: ShareType;
  category_id?: string;
  page_id?: string;
  password?: string;
  expires_at?: string;
}

// API Response typy
export interface ApiResponse<T> {
  data: T;
  meta?: {
    total_count?: number;
    filter_count?: number;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total_count: number;
    filter_count: number;
  };
}

// Předdefinované kategorie — nový účet je dostane v jazyce, ve kterém se registroval
export const PREDEFINED_CATEGORIES = [
  { name: { cs: 'Matematika', en: 'Maths' }, sort_order: 1 },
  { name: { cs: 'Čeština', en: 'Czech' }, sort_order: 2 },
  { name: { cs: 'Angličtina', en: 'English' }, sort_order: 3 },
  { name: { cs: 'Přírodověda', en: 'Science' }, sort_order: 4 },
  { name: { cs: 'Dějepis', en: 'History' }, sort_order: 5 },
  { name: { cs: 'Zeměpis', en: 'Geography' }, sort_order: 6 },
  { name: { cs: 'Umění', en: 'Art' }, sort_order: 7 },
  { name: { cs: 'Hudba', en: 'Music' }, sort_order: 8 },
  { name: { cs: 'Tělesná výchova', en: 'PE' }, sort_order: 9 },
  { name: { cs: 'Projekty', en: 'Projects' }, sort_order: 10 },
  { name: { cs: 'Výlety a události', en: 'Trips and events' }, sort_order: 11 },
  { name: { cs: 'Ostatní', en: 'Other' }, sort_order: 12 },
] as const;