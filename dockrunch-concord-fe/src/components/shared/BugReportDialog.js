import React, { useMemo, useState } from 'react';
import DraggableModal from '@/components/shared/DraggableModal';
import styles from '@/styles/dashboard.module.css';
import ui from '@/styles/header.module.css';
import { inter } from '@/utils/fonts';
import { useAuth } from '@/context/AuthContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck } from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';

const FORM_ID = '1FAIpQLSdlG6ZfpnoCmFKCt3Eb_cwopBptUlbMnNAeM1OdoHbd1cATYg';
const FORM_ACTION = `https://docs.google.com/forms/d/e/${FORM_ID}/formResponse`;
const ENTRY = {
	firstName: 'entry.637870396',
	lastName: 'entry.104806030',
	email: 'entry.1269217832',
	subject: 'entry.1081804200',
	description: 'entry.1768202956',
	pageAddress: 'entry.1273724938',
	browser: 'entry.151463973',
	steps: 'entry.957520980',
	date: 'entry.2129021992',
	time: 'entry.195511311',
	screenshot: 'entry.1668375930',
};

const BugReportDialog = ({ onClose }) => {
	const { user } = useAuth();

	const [subject, setSubject] = useState('');
	const [description, setDescription] = useState('');
	const [steps, setSteps] = useState('');
	const [screenshotUrl, setScreenshotUrl] = useState('');
	const [screenshotUploading, setScreenshotUploading] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState(false);

	const pageAddress = useMemo(() => {
		if (typeof window === 'undefined') return '';
		const url = window.location.href;
		const title = typeof document !== 'undefined' ? document.title : '';
		let heading = '';
		if (typeof document !== 'undefined') {
			const el = document.querySelector('main h1, main h2, main h3, [role="heading"], h1, h2');
			heading = el?.textContent?.trim() || '';
		}
		const ctx = window.__DOKRUNCH_PAGE_CONTEXT__;
		const parts = [];
		if (title) parts.push(`Title: ${title}`);
		if (heading) parts.push(`Heading: ${heading}`);
		if (ctx?.section) {
			const ctxParts = [`Section: ${ctx.section}`];
			if (ctx.pageTitle) ctxParts.push(`Tab: ${ctx.pageTitle}`);
			if (ctx.pageId) ctxParts.push(`TabId: ${ctx.pageId}`);
			parts.push(ctxParts.join(' | '));
		}
		parts.push(`URL: ${url}`);
		return parts.join(' || ');
	}, []);
	const browserStr = useMemo(() => (typeof navigator !== 'undefined' ? navigator.userAgent : ''), []);

	const initialDate = useMemo(() => {
		const now = new Date();
		const pad = (n) => String(n).padStart(2, '0');
		return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	}, []);
	const initialTime = useMemo(() => {
		const now = new Date();
		const pad = (n) => String(n).padStart(2, '0');
		return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
	}, []);

	const [dateStr] = useState(initialDate);
	const [timeStr] = useState(initialTime);

	const firstName = user?.first_name || user?.firstName || user?.username?.split(' ')?.[0] || '';
	const lastName = user?.last_name || user?.lastName || (user?.username?.split(' ')?.slice(1)?.join(' ') || '');
	const email = user?.email || '';

	const handleScreenshotChange = async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			setScreenshotUploading(true);
			const reader = new FileReader();
			const fileData = await new Promise((resolve, reject) => {
				reader.onload = (ev) => resolve(ev.target.result);
				reader.onerror = (err) => reject(err);
				reader.readAsDataURL(file);
			});
			const res = await fetch('/api/upload-to-cloudinary', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ data: fileData }),
			});
			const data = await res.json();
			if (!res.ok || !data?.url) throw new Error('Upload failed');
			setScreenshotUrl(data.url);
		} catch (err) {
			console.error(err);
			toast.error('Failed to upload screenshot. Please try again.');
		} finally {
			setScreenshotUploading(false);
		}
	};

	const handleSubmit = async (e) => {
		e.preventDefault();

		if (!firstName || !lastName || !email || !subject || !description || !pageAddress || !browserStr) {
			toast.info('Please fill in all required fields.');
			return;
		}

		setSubmitting(true);
		try {
			const params = new URLSearchParams();
			params.set(ENTRY.firstName, firstName);
			params.set(ENTRY.lastName, lastName);
			params.set(ENTRY.email, email);
			params.set(ENTRY.subject, subject);
			params.set(ENTRY.description, description);
			params.set(ENTRY.pageAddress, pageAddress);
			params.set(ENTRY.browser, browserStr);
			params.set(ENTRY.date, dateStr);
			params.set(ENTRY.time, timeStr);
			if (steps) params.set(ENTRY.steps, steps);
			if (screenshotUrl) params.set(ENTRY.screenshot, screenshotUrl);

			const submitUrl = `${FORM_ACTION}?${params.toString()}`;
			await fetch(submitUrl, { method: 'GET', mode: 'no-cors' });

			setSubmitted(true);
		} catch (err) {
			console.error(err);
			toast.error('Failed to submit bug report. Please try again or use the full form.');
		} finally {
			setSubmitting(false);
		}
	};

	const handleReportAnother = () => {
		setSubject('');
		setDescription('');
		setSteps('');
		setScreenshotUrl('');
		setSubmitted(false);
	};

	return (
		<DraggableModal
			title="Report a Bug"
			onClose={onClose}
			initialSize={{ width: 560, height: 700 }}
			className={inter.className}
		>
			<div className={styles.uploadContent} style={{ padding: '12px' }}>
				{submitted ? (
					<div style={{ minHeight: 320, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, textAlign: 'center' }}>
						<FontAwesomeIcon icon={faCircleCheck} style={{ color: 'var(--success)', fontSize: 64 }} />
						<div style={{ fontWeight: 700, fontSize: '1.2rem' }}>Bug report submitted</div>
						<div className={ui?.hint}>Thanks! We’ve received your report.</div>
						<div className={styles.uploadActions} style={{ marginTop: 16 }}>
							<button type="button" className={`${styles.uploadBtn} ${styles.uploadBtnSecondary}`} onClick={onClose}>
								Close
							</button>
							<button type="button" className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`} onClick={handleReportAnother}>
								Report Another
							</button>
						</div>
					</div>
				) : (
					<form onSubmit={handleSubmit} className={ui.form}>
						<input type="hidden" value={firstName} />
						<input type="hidden" value={lastName} />
						<input type="hidden" value={email} />
						<input type="hidden" value={pageAddress} />
						<input type="hidden" value={browserStr} />
						<input type="hidden" value={dateStr} />
						<input type="hidden" value={timeStr} />

						<div className={ui.field}>
							<label className={ui.label}>Subject<span className={ui.req}> *</span></label>
							<input className={ui.input} value={subject} onChange={(e) => setSubject(e.target.value)} required />
						</div>

						<div className={ui.field}>
							<label className={ui.label}>Description<span className={ui.req}> *</span></label>
							<textarea className={ui.textarea} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} required />
							<div className={ui.hint}>Include what you expected to happen vs. what happened.</div>
						</div>

						<div className={ui.field}>
							<label className={ui.label}>Steps to Reproduce (optional)</label>
							<textarea className={ui.textarea} rows={3} value={steps} onChange={(e) => setSteps(e.target.value)} />
							<div className={ui.hint}>Numbered, concise steps help us reproduce the issue.</div>
						</div>

						<div className={ui.field}>
							<label className={ui.label}>Screenshot (optional)</label>
							<div className={ui.uploader}>
								<input type="file" accept="image/*" onChange={handleScreenshotChange} disabled={screenshotUploading} />
								{screenshotUploading && <span className={ui.muted}>Uploading...</span>}
								{!screenshotUploading && screenshotUrl && (
									<a href={screenshotUrl} target="_blank" rel="noreferrer" className={ui.link}>View uploaded image</a>
								)}
							</div>
							<div className={ui.hint}>Redact sensitive data before uploading.</div>
						</div>

						<div className={styles.uploadActions}>
							<button type="button" className={`${styles.uploadBtn} ${styles.uploadBtnSecondary}`} onClick={onClose} disabled={submitting}>
								Cancel
							</button>
							<button type="submit" className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`} disabled={submitting || screenshotUploading}>
								{submitting ? 'Submitting...' : 'Submit Bug Report'}
							</button>
						</div>
					</form>
				)}
			</div>
		</DraggableModal>
	);
};

export default BugReportDialog;