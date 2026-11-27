import React, { useState, useEffect } from 'react';
import { Plus, Trash2, ArrowRight, RefreshCw, Monitor } from 'lucide-react';
import { formatId, isValidId } from '../lib/utils';

export function AddressBookView({
  contacts,
  peerStatuses,
  onRefreshStatuses,
  onSaveContact,
  onDeleteContact,
  onConnect
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [tag, setTag] = useState('Kişisel');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    onRefreshStatuses();
  }, [contacts.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isValidId(id)) {
      setErr('Lütfen 9 haneli geçerli bir JustConnect ID girin.');
      return;
    }
    setErr('');
    await onSaveContact({ id, name: name.trim() || `Cihaz ${formatId(id)}`, tag, note });
    setId('');
    setName('');
    setNote('');
    setShowAdd(false);
  };

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1>Adres Defteri</h1>
          <p className="muted">Sık bağlandığınız bilgisayarları kaydedin, çevrimiçi durumlarını görün.</p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={onRefreshStatuses}>
            <RefreshCw size={15} />
            <span>Durumları Yenile</span>
          </button>
          <button type="button" className="btn-primary" onClick={() => setShowAdd((v) => !v)}>
            <Plus size={16} />
            <span>Yeni Cihaz Ekle</span>
          </button>
        </div>
      </div>

      {showAdd && (
        <form className="card add-contact-form" onSubmit={handleSubmit}>
          <div className="form-grid">
            <label className="field-col">
              <span>JustConnect ID *</span>
              <input
                value={id}
                onChange={(e) => setId(formatId(e.target.value))}
                placeholder="482 910 337"
                maxLength={11}
                required
              />
            </label>
            <label className="field-col">
              <span>Cihaz Adı</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn. Ofis PC / Kardeşim Laptop"
                maxLength={50}
              />
            </label>
            <label className="field-col">
              <span>Etiket</span>
              <input
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Ev / İş / Aile"
                maxLength={20}
              />
            </label>
            <label className="field-col">
              <span>Not</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Kısa açıklama..."
                maxLength={100}
              />
            </label>
          </div>
          {err && <div className="err-inline">{err}</div>}
          <div className="form-footer">
            <button type="button" className="btn-secondary" onClick={() => setShowAdd(false)}>Vazgeç</button>
            <button type="submit" className="btn-primary">Kaydet</button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="empty-card">
          Adres defteriniz boş. &quot;Yeni Cihaz Ekle&quot; butonuna basarak bilgisayar kaydedebilirsiniz.
        </div>
      ) : (
        <div className="contact-grid">
          {contacts.map((c) => {
            const st = peerStatuses[c.id];
            const online = st?.online;
            return (
              <div key={c.id} className="card contact-card">
                <div className="contact-top">
                  <div className="contact-icon">
                    <Monitor size={19} />
                    <span className={`presence-dot ${online ? 'online' : 'offline'}`} />
                  </div>
                  <div className="contact-meta">
                    <div className="contact-name">{c.name}</div>
                    <div className="contact-id">{formatId(c.id)}</div>
                  </div>
                  <span className="quick-tag">{c.tag || 'Genel'}</span>
                </div>

                {c.note && <div className="contact-note">{c.note}</div>}

                <div className="contact-actions">
                  <span className={`presence-label ${online ? 'text-green' : 'muted'}`}>
                    {online ? `Çevrimiçi${st.alias ? ` · ${st.alias}` : ''}` : 'Çevrimdışı'}
                  </span>
                  <div className="btn-pair">
                    <button
                      type="button"
                      className="icon-btn-danger"
                      title="Sil"
                      onClick={() => onDeleteContact(c.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                    <button type="button" className="btn-primary btn-sm" onClick={() => onConnect(c.id)}>
                      <span>Bağlan</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
