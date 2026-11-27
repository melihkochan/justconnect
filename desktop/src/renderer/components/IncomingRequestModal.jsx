import React, { useState } from 'react';
import { ShieldAlert, Check, X, MousePointer, Clipboard, FolderUp, Volume2 } from 'lucide-react';
import { formatId } from '../lib/utils';

export function IncomingRequestModal({ request, defaultPermissions, onAccept, onReject }) {
  const [perms, setPerms] = useState({ ...defaultPermissions });

  if (!request) return null;

  const toggle = (k) => setPerms((p) => ({ ...p, [k]: !p[k] }));

  return (
    <div className="modal-backdrop">
      <div className="modal-card incoming-modal">
        <div className="incoming-head">
          <div className="incoming-pulse">
            <ShieldAlert size={24} />
          </div>
          <div>
            <h2>Gelen Bağlantı İsteği</h2>
            <p className="muted small">
              <strong>{request.viewerName}</strong> ({/^\d{9}$/.test(request.fromId) ? formatId(request.fromId) : request.fromId}) bilgisayarınıza bağlanmak istiyor.
            </p>
          </div>
        </div>

        <div className="perm-pills-title">Bu oturum için izinler:</div>
        <div className="perm-pills">
          <button type="button" className={`perm-pill ${perms.control ? 'on' : ''}`} onClick={() => toggle('control')}>
            <MousePointer size={14} /> Fare &amp; Klavye
          </button>
          <button type="button" className={`perm-pill ${perms.clipboard ? 'on' : ''}`} onClick={() => toggle('clipboard')}>
            <Clipboard size={14} /> Pano
          </button>
          <button type="button" className={`perm-pill ${perms.files ? 'on' : ''}`} onClick={() => toggle('files')}>
            <FolderUp size={14} /> Dosya Transferi
          </button>
          <button type="button" className={`perm-pill ${perms.audio ? 'on' : ''}`} onClick={() => toggle('audio')}>
            <Volume2 size={14} /> Sistem Sesi
          </button>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-danger-outline" onClick={() => onReject('Kullanıcı isteği reddetti.')}>
            <X size={16} /> Reddet
          </button>
          <button type="button" className="btn-accept" onClick={() => onAccept(perms)}>
            <Check size={16} /> Kabul Et &amp; Paylaş
          </button>
        </div>
      </div>
    </div>
  );
}
