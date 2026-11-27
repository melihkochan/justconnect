import React from 'react';
import { ArrowDownLeft, ArrowUpRight, Trash2, BookmarkPlus, Play } from 'lucide-react';
import { formatId, formatDuration, formatTimeAgo } from '../lib/utils';

export function HistoryView({ history, onConnect, onSaveContact, onClearHistory }) {
  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1>Bağlantı Geçmişi</h1>
          <p className="muted">Gelen ve giden son oturum kayıtları.</p>
        </div>
        {history.length > 0 && (
          <button type="button" className="btn-secondary" onClick={onClearHistory}>
            <Trash2 size={15} />
            <span>Geçmişi Temizle</span>
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="empty-card">Henüz oturum geçmişi bulunmuyor.</div>
      ) : (
        <div className="history-list">
          {history.map((item, idx) => (
            <div key={`${item.id}-${item.timestamp}-${idx}`} className="card history-row">
              <div className={`dir-badge ${item.direction === 'in' ? 'dir-in' : 'dir-out'}`}>
                {item.direction === 'in' ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
              </div>
              <div className="history-info">
                <div className="history-name">{item.name}</div>
                <div className="history-sub">
                  <span className="mono">{/^\d{9}$/.test(item.id) ? formatId(item.id) : item.id}</span>
                  <span>·</span>
                  <span>{item.direction === 'in' ? 'Gelen Oturum' : 'Giden Oturum'}</span>
                  <span>·</span>
                  <span>Süre: {formatDuration(item.durationSec)}</span>
                  <span>·</span>
                  <span>{formatTimeAgo(item.timestamp)}</span>
                </div>
              </div>
              {/^\d{9}$/.test(item.id) && (
                <div className="btn-pair">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    title="Adres Defterine Kaydet"
                    onClick={() => onSaveContact({ id: item.id, name: item.name, tag: 'Geçmiş' })}
                  >
                    <BookmarkPlus size={14} />
                  </button>
                  <button type="button" className="btn-primary btn-sm" onClick={() => onConnect(item.id)}>
                    <Play size={13} />
                    <span>Bağlan</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
