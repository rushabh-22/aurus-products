'use client';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { API } from '@/utils/API';
import { useAuth } from '@/context/AuthContext';
import { useNotificationsStore } from '@/state';
import { formatPacificDateOrDateOnly } from '@/utils/dates';
import {
  Bell, Check, CheckCheck, RefreshCw, X, Trash2, Send, Reply,
  Users, Megaphone, Mail, Zap, Radio, MessageCircle,
  ChevronDown, ChevronUp, Clock, User, Filter, Loader2,
  VolumeX, ArrowRight,
} from 'lucide-react';
import { Portal } from '@mantine/core';

/* ─── Flow config ────────────────────────────────────────────────────────── */
const FLOWS = [
  { key: 'direct',              label: 'Direct',     Icon: Mail,      availableTo: ['client_admin', 'loan_officer'] },
  { key: 'applicant_broadcast', label: 'Applicants', Icon: Users,     availableTo: ['loan_officer'] },
  { key: 'staff_broadcast',     label: 'Staff',      Icon: Megaphone, availableTo: ['client_admin', 'loan_officer'] },
];

const STAFF_ROLES = [
  { value: '',                   label: 'All Staff' },
  { value: 'client_admin',       label: 'Client Admin' },
  { value: 'loan_officer',       label: 'Loan Officer' },
  { value: 'underwriter',        label: 'Underwriter' },
  { value: 'processor',          label: 'Processor' },
  { value: 'closer',             label: 'Closer' },
  { value: 'compliance_officer', label: 'Compliance' },
  { value: 'loan_assistant',     label: 'Loan Assistant' },
  { value: 'appraiser',          label: 'Appraiser' },
];

/* ─── Type config — theme-aware Tailwind ────────────────────────────────── */
const TYPE_CFG = {
  event: {
    label: 'System',    Icon: Zap,
    pill:       'bg-info/10 text-info border-info/20',
    bar:        'bg-info',
    unreadCard: 'bg-info/[0.04] border-info/25',
    readCard:   'bg-bg-page border-border-color',
  },
  broadcast: {
    label: 'Broadcast', Icon: Radio,
    pill:       'bg-warning/10 text-warning border-warning/20',
    bar:        'bg-warning',
    unreadCard: 'bg-warning/[0.04] border-warning/25',
    readCard:   'bg-bg-page border-border-color',
  },
  manual: {
    label: 'Direct',    Icon: MessageCircle,
    pill:       'bg-success/10 text-success border-success/20',
    bar:        'bg-secondary',
    unreadCard: 'bg-success/[0.04] border-success/25',
    readCard:   'bg-bg-page border-border-color',
  },
};
const tc = (t) => TYPE_CFG[t] || TYPE_CFG.event;

/* ─── Helpers ────────────────────────────────────────────────────────────── */
const ago = (v) => {
  if (!v) return '';
  const s = Math.floor((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60)    return 'just now';
  if (s < 3600)  return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const shortDate = (v) =>
  formatPacificDateOrDateOnly(v, { month: 'short', day: 'numeric' });

const initials = (name = '') => {
  const parts = name.trim().split(' ').filter(Boolean);
  if (!parts.length) return '?';
  return parts.length > 1
    ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    : parts[0].slice(0, 2).toUpperCase();
};

const AVATAR_COLORS = [
  '#6366f1','#f59e0b','#10b981','#3b82f6',
  '#ef4444','#a855f7','#ec4899','#14b8a6',
];
const avatarBg = (name = '') => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[h];
};

/* Threshold (words) before "Read more" is shown */
const EXPAND_THRESHOLD = 10;
/* Above this threshold, open detail modal instead of expanding in-card */
const MODAL_DETAIL_THRESHOLD = 80;

/* ═══════════════════════════════════════════════════════════════════════════
   NOTIFICATION CARD
════════════════════════════════════════════════════════════════════════════ */
const APPLICANT_REPLY_TYPES = ['manual', 'broadcast'];

const MessageDetailModal = ({ n, cfg, senderName, onClose }) => (
  <Portal>
    <motion.div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/20 backdrop-blur-[1.5px] px-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 10 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 8 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] bg-bg-primary rounded-2xl border border-border-color shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-border-color bg-bg-secondary/30 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-text-primary truncate">{senderName}</p>
            <p className="text-[11px] text-text-tertiary">Full notification message</p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-[3px] rounded-full border ${cfg.pill}`}>
              {cfg.label}
            </span>
            <button
              onClick={onClose}
              aria-label="Close message"
              className="w-7 h-7 rounded-lg border border-border-color bg-bg-page hover:bg-danger/10 hover:border-danger/30 hover:text-danger text-text-secondary flex items-center justify-center transition-colors"
            >
              <X size={13} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="max-h-[52vh] overflow-y-auto pr-1">
            <p
              className="text-[14px] leading-[1.75] text-text-primary whitespace-pre-wrap break-words"
              style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}
            >
              {n.message}
            </p>
          </div>
          <div className="mt-3 pt-3 border-t border-border-color/60 text-[11px] text-text-tertiary">
            {shortDate(n.created_at)}
          </div>
        </div>
      </motion.div>
    </motion.div>
  </Portal>
);

const NotifCard = ({
  n, canSend, isApplicant,
  replyingTo, replyText, replyRef,
  onOpenReply, onReplyChange, onSubmitReply, onMarkRead,
  onDelete, isDeleting,
}) => {
  const cfg        = tc(n.type);
  const TypeIcon   = cfg.Icon;
  const isReplying = replyingTo === n.id;
  const canStaffReply = canSend && n.type === 'manual' && n.sender?.id;
  const canApplicantReply = isApplicant && APPLICANT_REPLY_TYPES.includes(n.type) && n.sender?.id;
  const canReply = canStaffReply || canApplicantReply;
  const senderName = n.sender?.name || 'System';
  const cardBg     = !n.is_read ? cfg.unreadCard : cfg.readCard;

  const wordCount = (n.message || '').trim().split(/\s+/).filter(Boolean).length;
  const canExpandInCard = wordCount > EXPAND_THRESHOLD && wordCount <= MODAL_DETAIL_THRESHOLD;
  const shouldOpenModal = wordCount > MODAL_DETAIL_THRESHOLD;
  const isLong = canExpandInCard || shouldOpenModal;
  const [expanded, setExpanded] = useState(false);
  const [showDetail, setShowDetail] = useState(false);

  return (
    <>
    <motion.article
      layout
      layoutId={`notif-${n.id}`}
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.96 }}
      transition={{
        layout:   { type: 'spring', damping: 28, stiffness: 260 },
        default:  { delay: 0.06, duration: 0.22, ease: 'easeOut' },
      }}
      whileHover={{ y: -2, transition: { duration: 0.14 } }}
      className={`relative rounded-2xl border overflow-hidden transition-colors duration-200 ${cardBg}`}
    >
      {/* Unread highlight treatment */}
      {!n.is_read && (
        <>
          <div className="absolute inset-0 rounded-2xl ring-4 border-primary  ring-primary  pointer-events-none" />
          <div className="absolute left-0 right-0 top-0 h-[1px] rounded-2xl bg-primary pointer-events-none" />
          <div className="absolute left-0 right-0 bottom-0 h-[1px] rounded-2xl bg-primary pointer-events-none" />
        </>
      )}

      <div className="flex gap-3.5 px-2 pt-3 pb-2 pl-4 ">


        {/* Body */}
        <div className="flex-1 min-w-0">

          {/* ── Row 1: type badge + new badge + timestamp ────────────────── */}
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <div
          className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-extrabold "
          style={{ background: avatarBg(senderName) }}
        >
          {initials(senderName)}
        </div>
            <span className="text-sm font-semibold text-text-secondary">{senderName}</span>
            </div>
            <div className="flex items-center gap-1 text-text-tertiary flex-shrink-0">
              <div>
                 <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-[3px] rounded-full border ${cfg.pill}`}>
                <TypeIcon size={9} strokeWidth={2.5} />
                {cfg.label}
              </span>
              {!n.is_read && (
                <span className="inline-flex items-center text-[10px] font-bold px-2 py-[3px] rounded-full bg-primary/10 text-primary border border-primary/90">
                  New
                </span>
              )}
              </div>
              <Clock size={10} strokeWidth={2} className=' text-text-primary' />
              <span className="text-[10px] text-text-primary font-medium">{ago(n.created_at)}</span>
            </div>
          </div>

          {/* ── Row 2: sender ────────────────────────────────────────────── */}
          {/* <div className="flex items-center gap-1.5 mb-2.5">
            <User size={10} strokeWidth={2} className="text-text-tertiary" />
            <span className="text-[11px] font-semibold text-text-tertiary">{senderName}</span>
          </div> */}

          {/* ── Row 3: message body ───────────────────────────────────────── */}
          <div className="relative">
            <motion.p
              layout="position"
              className={`text-[14.5px] leading-[1.7] break-words text-text-primary ${
                !n.is_read ? 'font-[450]' : 'font-normal '
              } ${isLong && !expanded ? 'line-clamp-2' : ''}`}
              style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}
            >
              {n.message}
            </motion.p>

            {n.parent && (
              <div className="mt-2 flex items-start gap-2 text-[11px] text-text-tertiary">
                <Reply size={13} strokeWidth={2} className="text-text-tertiary flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-[11px] text-text-primary leading-tight">
                    In reply to {n.parent?.sender?.name || 'a previous message'}
                  </p>
                  {n.parent?.message_preview && (
                    <p className="text-[10px] text-text-secondary leading-normal line-clamp-2">
                      “{n.parent.message_preview}”
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Fade mask when collapsed */}
            {isLong && !expanded && (
              <div
                className="absolute bottom-0 left-0 right-0 h-5 pointer-events-none"
                // style={{ background: 'linear-gradient(to top, var(--bg-secondary, #f8fafc) 30%, transparent)' }}
              />
            )}
          </div>

          {/* ── Read more / less ────────────────────────────────────────── */}
          {isLong && (
            <button
              onClick={() => {
                if (shouldOpenModal) {
                  setShowDetail(true);
                  return;
                }
                setExpanded((p) => !p);
              }}
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline underline-offset-2 transition-colors select-none"
            >
              {shouldOpenModal
                ? <><ChevronDown size={12} strokeWidth={2.5} /> Read more</>
                : expanded
                  ? <><ChevronUp size={12} strokeWidth={2.5} /> Read less</>
                  : <><ChevronDown size={12} strokeWidth={2.5} /> Read more</>
              }
            </button>
          )}
         
          {/* ── Inline reply input ───────────────────────────────────────── */}
          <AnimatePresence>
            {isReplying && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="flex gap-2 mt-3 pt-3 pl-0.5 py-2 border-t border-border-color/50">
                  <input
                    ref={replyRef}
                    value={replyText}
                    onChange={(e) => { 
                      onReplyChange(e.target.value);
                      e.target.style.height = "auto";
                      e.target.style.height = e.target.scrollHeight + "px";
                    }}
                    rows={1}
                    placeholder="Write a reply…"
                    className="flex-1 text-sm bg-input-bg border border-input-border text-input-text rounded-md px-3 py-2.5 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-text-tertiary"
                  />
                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    onClick={() => onSubmitReply(n)}
                    disabled={!replyText.trim()}
                    className="flex-shrink-0 w-10 h-10 rounded-xl bg-primary hover:bg-primary-dark text-button-text flex items-center justify-center disabled:opacity-40 transition-colors"
                  >
                    <Send size={14} strokeWidth={2} />
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Bottom action row ────────────────────────────────────────── */}
          <div className="flex items-center justify-between mt-0 pt-3 border-t border-border-color/50">
            <span className="text-[10px] text-text-primary select-none font-medium">
              {shortDate(n.created_at)}
            </span>

            <div className="flex items-center gap-1.5">
              {!n.is_read && (
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  onClick={() => onMarkRead(n.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-success bg-success/10 hover:bg-success/20 border border-success/20 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <Check size={11} strokeWidth={2.5} />
                  Mark Read
                </motion.button>
              )}
              {canReply && (
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  onClick={() => onOpenReply(n.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 px-2.5 py-1 rounded-lg transition-colors"
                >
                  <Reply size={11} strokeWidth={2.5} />
                  {isReplying ? 'Cancel' : 'Reply'}
                </motion.button>
              )}
              {onDelete && (
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  onClick={() => onDelete(n.id)}
                  disabled={isDeleting}
                  title="Delete notification"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-danger bg-danger/10 hover:bg-danger/20 border border-danger/20 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  <Trash2 size={11} strokeWidth={2.5} />
                  Delete
                </motion.button>
              )}
            </div>
          </div>

          

        </div>
      </div>
    </motion.article>
    <AnimatePresence>
      {showDetail && (
        <MessageDetailModal
          n={n}
          cfg={cfg}
          senderName={senderName}
          onClose={() => setShowDetail(false)}
        />
      )}
    </AnimatePresence>
    </>
  );
};

/* ═══════════════════════════════════════════════════════════════════════════
   COMPOSE SHEET (absolute overlay)
════════════════════════════════════════════════════════════════════════════ */
const ComposeSheet = ({
  flowOpts, flow, setFlow, hint,
  role, setRole, recipientId, setRecipientId, peers,
  msg, setMsg, sending, error, success,
  onSend, onClose, onReset,
}) => (
<motion.div
  className="fixed inset-0 z-[999] flex items-center justify-center bg-black/10 backdrop-blur-[1.5px]"
  onClick={onClose}
>
  <motion.div
    initial={{ scale: 0.96, opacity: 0 }}
    animate={{ scale: 1, opacity: 1 }}
    exit={{ scale: 0.96, opacity: 0 }}
    transition={{ duration: 0.2 }}
    onClick={(e) => e.stopPropagation()}
    className="w-full max-w-[560px] bg-bg-primary rounded-2xl border border-border-color shadow-2xl"
  >
    <div className="p-5 pb-6">
        {/* Handle */}
        {/* <div className="w-10 h-1 bg-border-color rounded-full mx-auto mb-5" /> */}

        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Mail size={16} className="text-primary" strokeWidth={2} />
            </div>
            <span className="text-md font-extrabold text-text-primary tracking-tight">New Notification</span>
          </div>
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => { onClose(); onReset(); }}
            className="w-8 h-8 rounded-xl border border-border-color bg-bg-secondary hover:bg-danger/10 hover:border-danger/30 hover:text-danger text-text-secondary flex items-center justify-center transition-colors"
          >
            <X size={14} strokeWidth={2} />
          </motion.button>
        </div>

        <div className="flex flex-col gap-4">
          {/* Flow selector */}
          <div>
            <p className="text-[12px] font-bold text-text-tertiary uppercase tracking-widest mb-2">Send To</p>
            <div className="flex gap-1.5 p-1 bg-bg-secondary rounded-2xl border border-border-color">
              {flowOpts.map(({ key, label, Icon: FIcon }) => (
                <button
                  key={key}
                  onClick={() => { setFlow(key); onReset(); }}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-sm font-bold transition-all ${
                    flow === key
                      ? 'bg-primary text-button-text shadow-sm'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
                  }`}
                >
                  <FIcon size={12} strokeWidth={2} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Hint */}
          {hint && (
            <div className="flex items-start gap-2 px-3 py-2.5 bg-info/5 border border-info/15 rounded-xl">
              <ArrowRight size={12} className="text-info mt-0.5 flex-shrink-0" strokeWidth={2.5} />
              <p className="text-sm text-info leading-relaxed">{hint}</p>
            </div>
          )}

          {/* Staff role */}
          {flow === 'staff_broadcast' && (
            <div>
              <label className="block text-[12px] font-bold text-text-tertiary uppercase tracking-widest mb-2">Role Filter</label>
              <div className="relative">
                <select
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  className="w-full appearance-none bg-input-bg border border-input-border text-input-text text-sm rounded-xl px-3 py-2.5 pr-9 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10 transition-all cursor-pointer"
                >
                  {STAFF_ROLES.map(r => (
                    <option key={r.value || 'all'} value={r.value}>{r.label}</option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
              </div>
            </div>
          )}

          {/* Recipient */}
          {flow === 'direct' && (
            <div>
              <label className="block text-[10px] font-bold text-text-tertiary uppercase tracking-widest mb-2">
                Recipient
                {peers.length > 0 && <span className="font-normal normal-case ml-1 text-text-tertiary/70">({peers.length} available)</span>}
              </label>
              <div className="relative">
                <select
                  value={recipientId}
                  onChange={e => setRecipientId(e.target.value)}
                  className="w-full appearance-none bg-input-bg border border-input-border text-input-text text-sm rounded-xl px-3 py-2.5 pr-9 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10 transition-all cursor-pointer"
                >
                  <option value="">Select recipient…</option>
                  {peers.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name || r.email} — {(r.role || []).join(', ') || 'user'}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
              </div>
            </div>
          )}

          {/* Message */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[10px] font-bold text-text-tertiary uppercase tracking-widest">Message</label>
              <span className="text-[10px] text-text-tertiary">{msg.length} chars</span>
            </div>
            <textarea
              autoFocus
              value={msg}
              onChange={e => setMsg(e.target.value)}
              rows={4}
              placeholder="Write your message…"
              disabled={sending}
              className="w-full bg-input-bg border border-input-border text-input-text text-md leading-relaxed rounded-xl px-3 py-3 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10 resize-none transition-all placeholder:text-text-tertiary disabled:opacity-50"
            />
          </div>

          {/* Feedback */}
          <AnimatePresence mode="wait">
            {error && (
              <motion.div key="err" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-start gap-2 px-3 py-2.5 bg-danger/5 border border-danger/20 rounded-xl">
                <X size={12} className="text-danger mt-0.5 flex-shrink-0" />
                <p className="text-xs text-danger">{error}</p>
              </motion.div>
            )}
            {success && (
              <motion.div key="ok" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-start gap-2 px-3 py-2.5 bg-success/5 border border-success/20 rounded-xl">
                <Check size={12} className="text-success mt-0.5 flex-shrink-0" />
                <p className="text-xs text-success">{success}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Buttons */}
          <div className="flex gap-2 pt-1">
            <button
              disabled={sending}
              onClick={() => { onClose(); onReset(); }}
              className="flex-1 py-2.5 rounded-xl border border-border-color bg-bg-secondary text-text-secondary text-sm font-semibold hover:bg-bg-tertiary hover:text-text-primary transition-colors disabled:opacity-40"
            >
              Cancel
            </button>
            <motion.button
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              onClick={onSend}
              disabled={sending || !msg.trim()}
              className="flex-[2] py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-button-text text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
            >
              {sending
                ? <><Loader2 size={14} className="animate-spin" /> Sending…</>
                : <><Send size={14} strokeWidth={2} /> Send Notification</>
              }
            </motion.button>
          </div>
        </div>
      </div>
  </motion.div>
</motion.div>
);

const MemoNotifCard = memo(NotifCard, (prev, next) => (
  prev.n === next.n &&
  prev.canSend === next.canSend &&
  prev.isApplicant === next.isApplicant &&
  prev.replyingTo === next.replyingTo &&
  prev.replyText === next.replyText &&
  prev.isDeleting === next.isDeleting &&
  prev.onOpenReply === next.onOpenReply &&
  prev.onReplyChange === next.onReplyChange &&
  prev.onSubmitReply === next.onSubmitReply &&
  prev.onMarkRead === next.onMarkRead &&
  prev.onDelete === next.onDelete
));

/* ═══════════════════════════════════════════════════════════════════════════
   MAIN PANEL
════════════════════════════════════════════════════════════════════════════ */
const NotificationPanel = ({ title = 'Notifications', onClose, onUnreadCountChange }) => {
  const { user } = useAuth();

  const notifications = useNotificationsStore((state) => state.notifications);
  const recipients = useNotificationsStore((state) => state.recipients);
  const loading = useNotificationsStore((state) => state.loading);
  const wsStatus = useNotificationsStore((state) => state.wsStatus);
  const fetchNotifications = useNotificationsStore((state) => state.fetchNotifications);
  const fetchRecipients = useNotificationsStore((state) => state.fetchRecipients);
  const setRecipients = useNotificationsStore((state) => state.setRecipients);
  const markReadLocal = useNotificationsStore((state) => state.markReadLocal);
  const markAllReadLocal = useNotificationsStore((state) => state.markAllReadLocal);
  const deleteLocal = useNotificationsStore((state) => state.deleteLocal);
  const connectNotifications = useNotificationsStore((state) => state.connect);
  const disconnectNotifications = useNotificationsStore((state) => state.disconnect);

  const [sending,       setSending]       = useState(false);
  const [error,         setError]         = useState('');
  const [success,       setSuccess]       = useState('');
  const [deletingNotifications, setDeletingNotifications] = useState([]);
  const [tab,           setTab]           = useState('all');
  const [filter,        setFilter]        = useState('all');
  const [composeOpen,   setComposeOpen]   = useState(false);
  const [flow,          setFlow]          = useState('');
  const [msg,           setMsg]           = useState('');
  const [role,          setRole]          = useState('');
  const [recipientId,   setRecipientId]   = useState('');
  const [replyingTo,    setReplyingTo]    = useState(null);
  const [replyText,     setReplyText]     = useState('');
  const replyRef = useRef(null);

  const activeRole = user?.activeRole || user?.role?.[0] || '';
  const isCA    = activeRole === 'client_admin';
  const isLO    = activeRole === 'loan_officer';
  const isApplicant = activeRole === 'loan_applicant' || user?.role?.includes('loan_applicant');
  const canSend = isCA || isLO;

  const unread = useMemo(() => notifications.filter(n => !n.is_read).length, [notifications]);
  useEffect(() => { onUnreadCountChange?.(unread); }, [unread, onUnreadCountChange]);

  const flowOpts = useMemo(() => FLOWS.filter(f => f.availableTo.includes(activeRole)), [activeRole]);
  useEffect(() => {
    if (flowOpts.length && (!flow || !flowOpts.some(f => f.key === flow)))
      setFlow(flowOpts[0].key);
  }, [flowOpts, flow]);

  const shown = useMemo(() => {
    let base = notifications;
    if (tab === 'unread') base = base.filter(n => !n.is_read);
    if (filter !== 'all') base = base.filter(n => n.type === filter);
    return base;
  }, [notifications, tab, filter]);

  const hint = useMemo(() => {
    if (flow === 'direct')              return isCA && !isLO ? 'Direct message to admin or staff' : '1-on-1 with an applicant or staff member';
    if (flow === 'applicant_broadcast') return 'Broadcast to all your assigned applicants';
    if (flow === 'staff_broadcast')     return role ? `Sending to all "${role}" in your organisation` : 'Broadcast to all staff in your organisation';
    return '';
  }, [flow, isCA, isLO, role]);

  const fetch_ = useCallback(async () => {
    if (!user) return;
    setError('');
    const result = await fetchNotifications();
    if (!result?.ok) {
      setError('Failed to load notifications.');
    }
  }, [user, fetchNotifications]);

  useEffect(() => { fetch_(); }, [fetch_]);
  useEffect(() => {
    if (!user) return;
    const id = setInterval(fetch_, 15000);
    return () => clearInterval(id);
  }, [user, fetch_]);

  const markAllRead = useCallback(async () => {
    const ids = notifications.filter(n => !n.is_read).map(n => n.id);
    if (!ids.length) return;
    try {
      await API.post('/notifications/read/', { notification_ids: ids });
      markAllReadLocal(ids);
    } catch {}
  }, [notifications, markAllReadLocal]);

  const markSingleRead = useCallback(async (id) => {
    try {
      await API.post('/notifications/read/', { notification_id: id });
      markReadLocal(id);
    } catch (e) { console.error('Failed to mark as read', e); }
  }, [markReadLocal]);

  useEffect(() => {
    if (!(isCA || isLO)) {
      setRecipients([]);
      return;
    }
    fetchRecipients();
  }, [isCA, isLO, fetchRecipients, setRecipients]);

  useEffect(() => {
    if (!user) {
      disconnectNotifications();
      return;
    }
    const tok = localStorage.getItem('accessToken');
    if (!tok) {
      disconnectNotifications();
      return;
    }
    connectNotifications({ token: tok, apiUrl: process.env.NEXT_PUBLIC_API_URL });
    return () => {
      disconnectNotifications();
    };
  }, [user, connectNotifications, disconnectNotifications]);

  const resetCompose = () => { setMsg(''); setRole(''); setRecipientId(''); };

  const send = async () => {
    if (!canSend || !msg.trim()) return;
    setSending(true); setError(''); setSuccess('');
    try {
      if (flow === 'direct') {
        if (!recipientId) { setError('Please select a recipient.'); setSending(false); return; }
        await API.post('/notifications/send/', { recipient_id: Number(recipientId), message: msg.trim() });
      } else if (flow === 'applicant_broadcast') {
        await API.post('/notifications/send/', { message: msg.trim(), role: 'loan_applicant' });
      } else {
        const p = { message: msg.trim() }; if (role) p.role = role;
        await API.post('/notifications/send/', p);
      }
      setSuccess('Notification sent successfully!');
      resetCompose();
      setTimeout(() => { setComposeOpen(false); setSuccess(''); }, 1600);
      fetch_();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to send. Please try again.');
    } finally { setSending(false); }
  };

  const openReply = useCallback((id) => {
    setReplyingTo(prev => prev === id ? null : id);
    setReplyText('');
    setTimeout(() => replyRef.current?.focus(), 80);
  }, []);

  const submitReply = useCallback(async (n) => {
    if (!replyText.trim()) return;
    setSending(true);
    try {
      await API.post('/notifications/send/', {
        recipient_id: n.sender.id,
        message: replyText.trim(),
        parent_notification_id: n.id,
      });
      setReplyText(''); setReplyingTo(null);
      setSuccess('Reply sent!');
      setTimeout(() => setSuccess(''), 2500);
    } catch { setError('Failed to send reply.'); }
    finally { setSending(false); }
  }, [replyText]);

  const deleteNotification = useCallback(async (notificationId) => {
    if (!notificationId) return;
    setDeletingNotifications(prev => [...prev, notificationId]);
    try {
      await API.post('/notifications/delete/', { notification_id: notificationId });
      deleteLocal(notificationId);
      if (replyingTo === notificationId) {
        setReplyingTo(null);
        setReplyText('');
      }
    } catch (err) {
      console.error('Failed to delete notification', err);
    } finally {
      setDeletingNotifications(prev => prev.filter(id => id !== notificationId));
    }
  }, [replyingTo, deleteLocal]);

  /* ── render ───────────────────────────────────────────────────────────── */
  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="relative flex flex-col w-[420px] h-[80vh] max-h-[820px] min-h-[480px] bg-bg-main border border-border-color rounded-3xl shadow-theme overflow-hidden text-text-primary text-sm"
    >

      {/* ── HEADER ─────────────────────────────────────────────────────── */}
      <div className="flex-shrink-0 px-5 py-4 border-b border-border-color bg-bg-secondary/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                <Bell size={20} className="text-primary" strokeWidth={2} />
              </div>
              <AnimatePresence>
                {unread > 0 && (
                  <motion.span
                    key="badge"
                    initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                    className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[9px] font-black flex items-center justify-center border-2 border-bg-primary"
                  >
                    {unread > 99 ? '99+' : unread}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <div>
              <p className="text-[17px] font-extrabold text-text-primary tracking-tight leading-tight">{title}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <motion.span
                  animate={wsStatus === 'on' ? { opacity: [0.4, 1, 0.4] } : {}}
                  transition={{ duration: 2, repeat: Infinity }}
                  className={`w-1.5 h-1.5 rounded-full ${wsStatus === 'on' ? 'bg-success' : 'bg-text-tertiary'}`}
                />
                <span className={`text-[10px] font-semibold ${wsStatus === 'on' ? 'text-success' : 'text-text-tertiary'}`}>
                  {wsStatus === 'on' ? 'Live updates' : 'Offline'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {unread > 0 && (
              <motion.button
                whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}
                onClick={markAllRead}
                title="Mark all as read"
                className="w-8 h-8 rounded-xl border border-border-color bg-bg-page hover:bg-success/10 hover:border-success/30 hover:text-success text-text-secondary flex items-center justify-center transition-colors"
              >
                <CheckCheck size={14} strokeWidth={2} />
              </motion.button>
            )}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={fetch_}
              disabled={loading}
              title="Refresh"
              className="w-8 h-8 rounded-xl border border-border-color bg-bg-page hover:bg-bg-tertiary text-text-secondary flex items-center justify-center transition-colors disabled:opacity-40"
            >
              {loading
                ? <Loader2 size={14} className="animate-spin" />
                : <RefreshCw size={14} strokeWidth={2} />}
            </motion.button>
            {onClose && (
              <motion.button
                whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}
                onClick={onClose}
                className="w-8 h-8 rounded-xl border border-border-color bg-bg-page hover:bg-danger/10 hover:border-danger/30 hover:text-danger text-text-secondary flex items-center justify-center transition-colors"
              >
                <X size={16} strokeWidth={2} />
              </motion.button>
            )}
          </div>
        </div>
      </div>

      {/* ── TAB + FILTER BAR ───────────────────────────────────────────── */}
      <div className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 border-b border-border-color bg-bg-secondary/20">
        <div className="flex items-center gap-1 p-1 bg-bg-page rounded-xl border border-border-color">
          {[
            { key: 'all',    label: 'All',    count: notifications.length },
            { key: 'unread', label: 'Unread', count: unread },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                tab === t.key
                  ? 'bg-primary text-button-text shadow-sm'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-tertiary'
              }`}
            >
              {t.label}
              <span className={`px-1.5 py-px rounded-full text-[9px] font-black leading-tight ${
                tab === t.key ? 'bg-white text-primary' : 'bg-bg-primary text-primary'
              }`}>
                {t.count}
              </span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="relative">
          <select
            value={filter}
            onChange={e => setFilter(e.target.value)}
            aria-label="Filter by type"
            className="appearance-none bg-bg-page border font-sans border-border-color text-text-secondary text-[13px] font-semibold rounded-xl pl-3 pr-7 py-1.5 outline-none focus:border-primary/40 cursor-pointer transition-colors"
          >
            <option value="all">All Types</option>
            <option value="event">⚡ System</option>
            <option value="broadcast">📡 Broadcast</option>
            <option value="manual">💬 Direct</option>
          </select>
          <Filter size={10} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        </div>
      </div>

      {/* ── SCROLL ZONE — the ONLY scrolling element in the panel ──────────
          flex-1 + min-h-0 are the critical pair:
          · flex-1    → expands to fill all remaining space after header/tabs/footer
          · min-h-0   → allows it to shrink below its content, enabling overflow-y-auto
      ─────────────────────────────────────────────────────────────────────── */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
        style={{ scrollbarWidth: 'thin', scrollbarColor: 'var(--border-color) transparent' }}
        role="feed"
        aria-label="Notification feed"
      >
        <div className="flex flex-col gap-3 px-4 pt-4 pb-5">

          {/* Loading */}
          {loading && shown.length === 0 && (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <Loader2 size={28} className="animate-spin text-primary opacity-50" />
              <span className="text-sm text-text-tertiary">Loading notifications…</span>
            </div>
          )}

          {/* Empty */}
          {!loading && shown.length === 0 && (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <motion.div
                animate={{ scale: [1, 1.06, 1] }}
                transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
                className="w-16 h-16 rounded-2xl bg-bg-secondary border border-border-color flex items-center justify-center"
              >
                <VolumeX size={26} className="text-text-tertiary" strokeWidth={1.5} />
              </motion.div>
              <p className="font-bold text-text-primary mt-1">All caught up!</p>
              <p className="text-xs text-text-tertiary text-center max-w-[200px]">
                {tab === 'unread' ? 'No unread notifications right now.' : 'Nothing to display here.'}
              </p>
            </div>
          )}

          {/* Cards */}
          <AnimatePresence initial={false}>
            {shown.map((n) => (
              <MemoNotifCard
                key={n.id}
                n={n}
                canSend={canSend}
                isApplicant={isApplicant}
                replyingTo={replyingTo}
                replyText={replyText}
                replyRef={replyRef}
                onOpenReply={openReply}
                onReplyChange={setReplyText}
                onSubmitReply={submitReply}
                onMarkRead={markSingleRead}
                onDelete={deleteNotification}
                isDeleting={deletingNotifications.includes(n.id)}
              />
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* ── FOOTER ─────────────────────────────────────────────────────── */}
      {canSend && (
        <div className="flex-shrink-0 px-4 py-3 border-t border-border-color bg-bg-secondary/30">
          <motion.button
            whileHover={{ scale: 1.015, y: -1 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => { setComposeOpen(true); setError(''); setSuccess(''); }}
            aria-label="Compose new notification"
            className="w-full py-3 rounded-2xl bg-primary hover:bg-primary-dark text-button-text font-extrabold tracking-wide flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <Mail size={15} strokeWidth={2} />
            New Notification
          </motion.button>
        </div>
      )}

      {/* ── COMPOSE OVERLAY ────────────────────────────────────────────── */}
      <Portal >
        {/* <AnimatePresence> */}
        {composeOpen && canSend && (
         
   <ComposeSheet
            flowOpts={flowOpts}
            flow={flow}
            setFlow={setFlow}
            hint={hint}
            role={role}
            setRole={setRole}
            recipientId={recipientId}
            setRecipientId={setRecipientId}
            peers={recipients}
            msg={msg}
            setMsg={setMsg}
            sending={sending}
            error={error}
            success={success}
            onSend={send}
            onClose={() => setComposeOpen(false)}
            onReset={resetCompose}
          />
        )}
      {/* </AnimatePresence> */}
      </Portal>

      {/* ── Reply toast ─────────────────────────────────────────────────── */}
      <AnimatePresence>
        {success && !composeOpen && (
          <motion.div
            key="toast"
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="absolute bottom-20 left-4 right-4 z-40 flex items-center gap-2 px-4 py-3 rounded-2xl bg-success/10 border border-success/25 text-success text-xs font-semibold shadow-theme"
          >
            <Check size={13} strokeWidth={2.5} />
            {success}
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};

export default NotificationPanel;
