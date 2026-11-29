import { useEffect, useRef, useState } from 'react';
import { STATUS_LABELS, type Application } from './shared/types';
import Logo from './Logo';
import { findDuplicate, formatDate, friendlyError, guessCompany } from './ui-helpers';

export default function QuickAdd() {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [link, setLink] = useState('');
  const [apps, setApps] = useState<Application[]>([]);
  const [error, setError] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [saved, setSaved] = useState(false);
  const companyInput = useRef<HTMLInputElement>(null);
  const roleInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return window.api.onQuickAddShown((clipboardLink) => {
      const guess = clipboardLink ? guessCompany(clipboardLink) : '';
      setCompany(guess);
      setRole('');
      setLink(clipboardLink ?? '');
      setError('');
      setAllowDuplicate(false);
      setSaved(false);
      window.api.listApplications().then(setApps);
      (guess ? roleInput : companyInput).current?.focus();
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') window.api.closeQuickAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const duplicate = findDuplicate(apps, company, role);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (duplicate && !allowDuplicate) {
      setAllowDuplicate(true); 
      return;
    }

    try {
      await window.api.createApplication({
        company,
        role,
        link: link.trim(),
        status: 'applied',
        location: '',
        notes: '',
        appliedAt: new Date().toISOString(),
        deadlineAt: null,
      });
      setSaved(true);
      setTimeout(() => window.api.closeQuickAdd(), 700);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  if (saved) {
    return (
      <main className="quick-add saved">
        <p className="saved-message">
          <span className="saved-check">✓</span> Added <b>{company}</b>
        </p>
      </main>
    );
  }

  return (
    <main className="quick-add">
      <form onSubmit={save}>
        <div className="qa-head">
          <Logo size={28} />
          <div>
            <span className="eyebrow">Quick add</span>
            <h1>Log an application</h1>
          </div>
        </div>
        <input
          aria-label="Company"
          ref={companyInput}
          value={company}
          onChange={(e) => {
            setCompany(e.target.value);
            setAllowDuplicate(false);
          }}
          placeholder="Company"
        />
        <input
          aria-label="Role"
          ref={roleInput}
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setAllowDuplicate(false);
          }}
          placeholder="Role"
        />
        <input
          aria-label="Job posting link"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="Job posting link (optional)"
        />

        {duplicate && allowDuplicate && (
          <p className="warning">
            Already tracking <b>{duplicate.company}</b> – {duplicate.role} ({STATUS_LABELS[duplicate.status]},{' '}
            {formatDate(duplicate.appliedAt)}). Press Enter to add anyway.
          </p>
        )}
        {error && <p className="error">{error}</p>}

        <footer>
          <span className="muted">Saved as Applied today · Esc to cancel</span>
          <button type="submit" className="primary" disabled={!company.trim() || !role.trim()}>
            {duplicate && allowDuplicate ? 'Add anyway' : 'Add'} <kbd>↵</kbd>
          </button>
        </footer>
      </form>
    </main>
  );
}