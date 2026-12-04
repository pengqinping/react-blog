import { useRef, useState } from 'react';
import type { FormEvent } from 'react';

type Profile = { name: string; email: string };
type FieldErrors = Partial<Record<keyof Profile, string>>;
type SubmittedProfile = Profile & { id: number; submittedAt: string };

function validate(profile: Profile): FieldErrors {
  const errors: FieldErrors = {};
  const name = profile.name.trim();
  const email = profile.email.trim();

  if (name.length < 2) errors.name = '姓名至少需要 2 个字符。';
  if (!email) errors.email = '请输入邮箱地址。';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = '请输入有效的邮箱格式。';

  return errors;
}

export function ProfileFormDemo() {
  const [profile, setProfile] = useState<Profile>({ name: '', email: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState<SubmittedProfile[]>([]);
  const [announcement, setAnnouncement] = useState('填写资料后提交，即可生成不可变快照。');
  const nextId = useRef(0);

  function updateField(field: keyof Profile, value: string) {
    setProfile((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setAnnouncement('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate(profile);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setAnnouncement('提交失败，请修正标出的字段。');
      return;
    }

    const snapshot: SubmittedProfile = {
      id: ++nextId.current,
      name: profile.name.trim(),
      email: profile.email.trim(),
      submittedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    };
    setSubmitted((current) => [snapshot, ...current].slice(0, 5));
    setAnnouncement(`提交成功：${snapshot.name}，${snapshot.email}。`);
  }

  function resetForm() {
    setProfile({ name: '', email: '' });
    setErrors({});
    setAnnouncement('表单已重置，之前的提交快照仍保留。');
  }

  return (
    <div className="profile-form-demo" style={{ display: 'grid', gap: 16 }}>
      <form className="panel" noValidate onSubmit={handleSubmit} aria-label="个人资料表单">
        <div style={{ display: 'grid', gap: 14 }}>
          <div>
            <label htmlFor="profile-name" style={{ display: 'block', marginBottom: 6, fontWeight: 650 }}>姓名</label>
            <input
              id="profile-name"
              name="name"
              value={profile.name}
              onChange={(event) => updateField('name', event.target.value)}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'profile-name-error' : undefined}
              placeholder="例如：林小满"
              autoComplete="name"
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #94a3b8', borderRadius: 8 }}
            />
            {errors.name && <p id="profile-name-error" style={{ margin: '6px 0 0', color: '#b91c1c', fontSize: 14 }}>{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="profile-email" style={{ display: 'block', marginBottom: 6, fontWeight: 650 }}>邮箱</label>
            <input
              id="profile-email"
              name="email"
              type="email"
              value={profile.email}
              onChange={(event) => updateField('email', event.target.value)}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'profile-email-error' : undefined}
              placeholder="name@example.com"
              autoComplete="email"
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: '1px solid #94a3b8', borderRadius: 8 }}
            />
            {errors.email && <p id="profile-email-error" style={{ margin: '6px 0 0', color: '#b91c1c', fontSize: 14 }}>{errors.email}</p>}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="button" type="submit">验证并提交</button>
            <button className="button button-secondary" type="button" onClick={resetForm}>重置表单</button>
          </div>
        </div>
        <p role="status" aria-live="polite" style={{ margin: '14px 0 0', minHeight: 24, color: '#334155' }}>{announcement}</p>
      </form>

      <section className="panel" aria-labelledby="profile-snapshots-title">
        <h3 id="profile-snapshots-title" style={{ marginTop: 0, fontSize: 17 }}>提交快照</h3>
        <p style={{ marginTop: 0, color: '#475569', fontSize: 14 }}>之后继续编辑输入框，不会改写已经提交的对象。</p>
        <div aria-live="polite">
          {submitted.length === 0 ? (
            <p style={{ marginBottom: 0 }}>暂无提交记录。</p>
          ) : (
            <ol style={{ display: 'grid', gap: 10, margin: 0, paddingLeft: 24 }}>
              {submitted.map((snapshot) => (
                <li key={snapshot.id}>
                  <strong>{snapshot.name}</strong> · {snapshot.email}
                  <span style={{ marginLeft: 8, color: '#64748b', fontSize: 13 }}>{snapshot.submittedAt}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
