import React, { useEffect, useLayoutEffect, useRef, useState, createContext, useContext } from 'react';
import { icons, LucideProps } from 'lucide-react';
import { createPortal } from 'react-dom';

export function Icon({ name, size = 16, ...p }: { name?: string | null } & LucideProps) {
  if (name?.startsWith('data:')) return <img src={name} width={size} height={size} style={{ borderRadius: 3, objectFit: 'cover' }} alt="" />;
  const C = (icons as any)[name || 'FileText'] ?? icons.FileText; return <C size={size} strokeWidth={1.7} absoluteStrokeWidth={false} {...p} />;
}
export function PageIcon({ icon, color, size = 16, fallback = 'FileText' }: { icon?: string | null; color?: string | null; size?: number; fallback?: string }) {
  return <span className="page-icon ico" style={{ width: size + 2, height: size + 2, color: color || undefined }}><Icon name={icon || fallback} size={size} /></span>;
}

// ---------- Tooltip ----------
export function Tip({ label, kbd, children, side = 'bottom' }: { label: string; kbd?: string; children: React.ReactElement; side?: 'bottom' | 'right' | 'top' }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null); const t = useRef<any>();
  const show = (e: React.MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); clearTimeout(t.current); t.current = setTimeout(() => setPos(side === 'right' ? { x: r.right + 8, y: r.top + r.height / 2 - 12 } : side === 'top' ? { x: r.left + r.width / 2, y: r.top - 30 } : { x: r.left + r.width / 2, y: r.bottom + 6 }), 450); };
  const hide = () => { clearTimeout(t.current); setPos(null); };
  useEffect(() => () => clearTimeout(t.current), []);
  return <>{React.cloneElement(children, { onMouseEnter: show, onMouseLeave: hide, onMouseDown: (e: any) => { hide(); children.props.onMouseDown?.(e); }, 'aria-label': children.props['aria-label'] ?? label })}
    {pos && createPortal(<div className="tooltip" style={{ left: pos.x, top: pos.y, transform: side === 'right' ? undefined : 'translateX(-50%)' }}>{label}{kbd && <span className="kbd">{kbd}</span>}</div>, document.body)}</>;
}

// ---------- Popover / menu ----------
export interface MenuItem { label?: string; icon?: string; hint?: string; danger?: boolean; onClick?: () => void; sep?: boolean; header?: string; disabled?: boolean; checked?: boolean }
export function Popover({ anchor, onClose, children, width, align = 'start' }: { anchor: { x: number; y: number } | DOMRect | HTMLElement | null; onClose: () => void; children: React.ReactNode; width?: number; align?: 'start' | 'end' }) {
  const ref = useRef<HTMLDivElement>(null); const [st, setSt] = useState<React.CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return; const r = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor as any;
    const el = ref.current.getBoundingClientRect(); let x = 'width' in r ? (align === 'end' ? r.right - el.width : r.left) : r.x; let y = 'height' in r ? r.bottom + 4 : r.y;
    if (x + el.width > innerWidth - 8) x = innerWidth - el.width - 8; if (y + el.height > innerHeight - 8) y = Math.max(8, ('top' in r ? r.top : y) - el.height - 4);
    setSt({ left: Math.max(8, x), top: y, width });
  }, [anchor]);
  useEffect(() => { const d = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); }; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; setTimeout(() => document.addEventListener('mousedown', d), 0); document.addEventListener('keydown', k, true); return () => { document.removeEventListener('mousedown', d); document.removeEventListener('keydown', k, true); }; }, [onClose]);
  if (!anchor) return null;
  return createPortal(<div ref={ref} className="pop" style={st} role="menu">{children}</div>, document.body);
}
export function Menu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  return <>{items.map((it, i) => it.sep ? <div key={i} className="menu-sep" /> : it.header ? <div key={i} className="menu-h">{it.header}</div> :
    <button key={i} className={'menu-item' + (it.danger ? ' danger' : '')} disabled={it.disabled} style={it.disabled ? { opacity: .45 } : undefined} onClick={() => { onClose(); it.onClick?.(); }} role="menuitem">
      {it.icon && <span className="ico"><Icon name={it.icon} size={15} /></span>}{it.label}{it.checked && <span className="hint"><Icon name="Check" size={14} /></span>}{it.hint && <span className="hint">{it.hint}</span>}
    </button>)}</>;
}
const MenuCtx = createContext<(e: { x: number; y: number }, items: MenuItem[]) => void>(() => {});
export function MenuHost({ children }: { children: React.ReactNode }) {
  const [m, setM] = useState<{ at: { x: number; y: number }; items: MenuItem[] } | null>(null);
  return <MenuCtx.Provider value={(at, items) => setM({ at, items })}>{children}{m && <Popover anchor={m.at} onClose={() => setM(null)}><Menu items={m.items} onClose={() => setM(null)} /></Popover>}</MenuCtx.Provider>;
}
export const useMenu = () => { const open = useContext(MenuCtx); return (e: React.MouseEvent, items: MenuItem[]) => { e.preventDefault(); e.stopPropagation(); open({ x: e.clientX, y: e.clientY }, items); }; };
export function MenuButton({ items, children, className = 'icon-btn', label, align }: { items: MenuItem[] | (() => MenuItem[]); children: React.ReactNode; className?: string; label: string; align?: 'start' | 'end' }) {
  const [a, setA] = useState<HTMLElement | null>(null);
  return <><button className={className} aria-label={label} title={label} onClick={(e) => setA(e.currentTarget)}>{children}</button>{a && <Popover anchor={a} align={align} onClose={() => setA(null)}><Menu items={typeof items === 'function' ? items() : items} onClose={() => setA(null)} /></Popover>}</>;
}

// ---------- Modal ----------
export function Modal({ title, sub, children, footer, onClose, width }: { title?: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode; footer?: React.ReactNode; onClose: () => void; width?: number }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; document.addEventListener('keydown', k, true); return () => document.removeEventListener('keydown', k, true); }, [onClose]);
  return createPortal(<div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal" style={width ? { width: 'min(' + width + 'px, 94vw)' } : undefined} role="dialog" aria-modal="true">
    {title && <div className="modal-h">{title}</div>}{sub && <div className="modal-sub">{sub}</div>}{children && <div className="modal-b">{children}</div>}{footer && <div className="modal-f">{footer}</div>}
  </div></div>, document.body);
}
type Ask = { title: string; text?: string; confirm?: string; cancel?: string; danger?: boolean; input?: string; placeholder?: string };
let askFn: (a: Ask) => Promise<string | boolean | null> = async () => null;
export const confirmDialog = (a: Ask) => askFn(a) as Promise<boolean>;
export const promptDialog = (a: Ask) => askFn({ ...a, input: a.input ?? '' }) as Promise<string | null>;
export function DialogHost() {
  const [q, setQ] = useState<(Ask & { resolve: (v: any) => void }) | null>(null); const [val, setVal] = useState('');
  askFn = (a) => new Promise((resolve) => { setVal(a.input ?? ''); setQ({ ...a, resolve }); });
  if (!q) return null; const done = (v: any) => { q.resolve(v); setQ(null); };
  return <Modal title={q.title} onClose={() => done(q.input !== undefined ? null : false)} width={440} footer={<><button className="btn" onClick={() => done(q.input !== undefined ? null : false)}>{q.cancel ?? 'Cancel'}</button><button className={'btn ' + (q.danger ? 'danger solid' : 'primary')} autoFocus={q.input === undefined} onClick={() => done(q.input !== undefined ? val : true)}>{q.confirm ?? 'OK'}</button></>}>
    {q.text && <div className="muted" style={{ fontSize: 13.5 }}>{q.text}</div>}
    {q.input !== undefined && <input className="input" autoFocus value={val} placeholder={q.placeholder} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') done(val); }} />}
  </Modal>;
}

export function Empty({ icon, title, text, action }: { icon: string; title: string; text?: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty"><div className="e-ico"><Icon name={icon} size={20} /></div><div className="e-title">{title}</div>{text && <div className="e-text">{text}</div>}{action}</div>;
}
export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) => <button role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} />;
export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: React.ReactNode; icon?: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="radiogroup">{options.map((o) => <button key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.icon && <Icon name={o.icon} size={14} />}{o.label}</button>)}</div>;
}
export const Check = ({ on, onChange, round, label }: { on: boolean; onChange: (v: boolean) => void; round?: boolean; label?: string }) => <button role="checkbox" aria-checked={on} aria-label={label} className={'checkbox' + (on ? ' on' : '') + (round ? ' round' : '')} onClick={(e) => { e.stopPropagation(); onChange(!on); }}>{on && <Icon name="Check" size={11} strokeWidth={3} />}</button>;
export const Kbd = ({ k }: { k: string }) => <span className="kbd">{k}</span>;

/** Windowed list for large collections — renders only visible rows. */
export function VirtualList<T>({ items, rowHeight, render, className, style }: { items: T[]; rowHeight: number; render: (item: T, i: number) => React.ReactNode; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null); const [top, setTop] = useState(0); const [h, setH] = useState(800);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setH(el.clientHeight)); ro.observe(el); return () => ro.disconnect(); }, []);
  const start = Math.max(0, Math.floor(top / rowHeight) - 8); const end = Math.min(items.length, Math.ceil((top + h) / rowHeight) + 8);
  return <div ref={ref} className={className} style={{ overflow: 'auto', ...style }} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
    <div style={{ height: items.length * rowHeight, position: 'relative' }}>{items.slice(start, end).map((it, i) => <div key={start + i} style={{ position: 'absolute', top: (start + i) * rowHeight, left: 0, right: 0, height: rowHeight }}>{render(it, start + i)}</div>)}</div>
  </div>;
}
