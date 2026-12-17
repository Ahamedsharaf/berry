// Local keyword-based icon classifier (no network, no AI). Icon names are lucide icon identifiers.
export const ICON_RULES: { icon: string; color?: string; words: string[] }[] = [
  { icon: 'Wallet', color: '#2F8F5B', words: ['finance', 'budget', 'money', 'expense', 'expenses', 'bank', 'salary', 'tax', 'taxes', 'savings', 'invoice', 'invoices', 'accounting', 'payment', 'payments'] },
  { icon: 'GraduationCap', color: '#315DE4', words: ['university', 'college', 'school', 'lecture', 'lectures', 'course', 'courses', 'semester', 'exam', 'exams', 'study', 'assignment', 'assignments', 'thesis', 'degree', 'campus', 'revision', 'examination', 'academic'] },
  { icon: 'Code', color: '#5B5FC7', words: ['software', 'development', 'code', 'coding', 'programming', 'api', 'bug', 'bugs', 'release', 'engineering', 'developer', 'frontend', 'backend', 'github', 'deploy', 'technical'] },
  { icon: 'Plane', color: '#1F8FB3', words: ['travel', 'trip', 'flight', 'vacation', 'holiday', 'itinerary', 'journey', 'visa', 'abroad'] },
  { icon: 'FileText', words: ['document', 'documents', 'docs', 'paper', 'papers', 'report', 'reports', 'register', 'specification', 'specifications', 'requirements'] },
  { icon: 'Mic', color: '#C2453D', words: ['meeting', 'meetings', 'minutes', 'standup', 'interview', 'call', 'calls', 'sync', 'podcast'] },
  { icon: 'User', words: ['personal', 'me', 'profile', 'myself', 'private', 'life'] },
  { icon: 'Briefcase', color: '#8A6A3F', words: ['business', 'work', 'company', 'client', 'clients', 'office', 'corporate', 'startup', 'sales', 'pipeline', 'career', 'job'] },
  { icon: 'Lightbulb', color: '#C99A1A', words: ['idea', 'ideas', 'brainstorm', 'brainstorming', 'inspiration', 'concept', 'concepts', 'thoughts'] },
  { icon: 'KeyRound', color: '#8A6A3F', words: ['password', 'passwords', 'credentials', 'login', 'logins', 'keys', 'secret', 'secrets', 'license', 'licenses'] },
  { icon: 'Camera', words: ['photography', 'photo', 'photos', 'camera', 'shoot', 'pictures', 'gallery'] },
  { icon: 'ShoppingBag', color: '#B8527A', words: ['shopping', 'groceries', 'grocery', 'buy', 'purchase', 'purchases', 'wishlist', 'store'] },
  { icon: 'Heart', color: '#C2453D', words: ['health', 'fitness', 'medical', 'doctor', 'wellness', 'workout', 'diet', 'habit', 'habits', 'gym'] },
  { icon: 'Microscope', color: '#2E7D74', words: ['research', 'experiment', 'experiments', 'science', 'lab', 'analysis', 'study notes', 'literature'] },
  { icon: 'Megaphone', color: '#C46A1F', words: ['marketing', 'campaign', 'campaigns', 'ads', 'advertising', 'social', 'content', 'brand', 'branding', 'seo', 'launch'] },
  { icon: 'PenTool', color: '#7A4FC4', words: ['design', 'designs', 'ui', 'ux', 'mockup', 'mockups', 'wireframe', 'wireframes', 'logo', 'illustration', 'typography'] },
  { icon: 'Users', words: ['family', 'kids', 'parents', 'friends', 'team', 'people', 'contacts', 'household'] },
  { icon: 'CalendarDays', words: ['calendar', 'schedule', 'planner', 'agenda', 'weekly', 'daily', 'monthly', 'events', 'appointments'] },
  { icon: 'Layers', color: '#315DE4', words: ['project', 'projects', 'roadmap', 'roadmaps', 'milestones', 'tracker', 'sprint', 'initiative'] },
  { icon: 'BookOpen', color: '#8A6A3F', words: ['reading', 'book', 'books', 'journal', 'diary', 'library', 'notes'] },
  { icon: 'Target', color: '#C2453D', words: ['goals', 'goal', 'objectives', 'okr', 'okrs', 'resolutions'] },
  { icon: 'House', words: ['home', 'house', 'apartment', 'rent', 'mortgage', 'renovation', 'chores'] },
  { icon: 'ShieldCheck', color: '#2F8F5B', words: ['insurance', 'warranty', 'warranties', 'security', 'emergency', 'identity', 'passport', 'certificate', 'certificates'] },
  { icon: 'Receipt', words: ['receipt', 'receipts', 'bills', 'bill', 'subscription', 'subscriptions'] },
  { icon: 'Music', words: ['music', 'song', 'songs', 'playlist', 'band', 'album'] },
  { icon: 'Utensils', words: ['recipe', 'recipes', 'cooking', 'food', 'meal', 'meals', 'restaurant'] },
  { icon: 'SquareCheck', words: ['todo', 'todos', 'tasks', 'checklist', 'checklists'] },
];

const STOP = new Set(['the', 'a', 'an', 'my', 'of', 'and', 'for', 'to', 'in', 'on', 'with', 'our']);

export function tokenize(s: string): string[] {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !STOP.has(w));
}

export interface IconSuggestion { icon: string; color?: string; score: number }

/** Suggest an icon for a title (and optional body). Title words weigh 3x body words. Returns null when no confident match. */
export function suggestIcon(title: string, body = ''): IconSuggestion | null {
  const tw = tokenize(title); const bw = tokenize(body).slice(0, 400);
  const scores = new Map<number, number>();
  ICON_RULES.forEach((rule, i) => {
    let sc = 0;
    for (const w of tw) if (rule.words.includes(w) || rule.words.some((rw) => w.length > 4 && (w.startsWith(rw) || rw.startsWith(w)))) sc += 3;
    for (const w of bw) if (rule.words.includes(w)) sc += 0.5;
    const tl = title.toLowerCase();
    for (const rw of rule.words) if (rw.includes(' ') && tl.includes(rw)) sc += 3;
    if (sc > 0) scores.set(i, sc);
  });
  let best = -1, bestScore = 0;
  for (const [i, sc] of scores) if (sc > bestScore) { best = i; bestScore = sc; }
  if (best < 0 || bestScore < 1.5) return null;
  return { icon: ICON_RULES[best].icon, color: ICON_RULES[best].color, score: bestScore };
}

/** Decide the icon for an entity: manual selections are never overwritten. */
export function resolveIcon(current: { icon?: string | null; icon_manual?: number | boolean }, title: string, body = '', autoEnabled = true): string | null {
  if (current.icon_manual) return current.icon ?? null;
  if (!autoEnabled) return current.icon ?? null;
  return suggestIcon(title, body)?.icon ?? current.icon ?? null;
}
