import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

export default function NotificationToast({ notification, onClose }) {
  if (!notification) return null;

  const { type, message } = notification;

  let borderColor = '#38bdf8';
  let bgColor = 'rgba(56, 189, 248, 0.12)';
  let Icon = Info;
  let textColor = '#7dd3fc';

  if (type === 'success') {
    borderColor = '#10b981';
    bgColor = 'rgba(16, 185, 129, 0.15)';
    Icon = CheckCircle2;
    textColor = '#34d399';
  } else if (type === 'error') {
    borderColor = '#f43f5e';
    bgColor = 'rgba(244, 63, 94, 0.15)';
    Icon = XCircle;
    textColor = '#fb7185';
  } else if (type === 'warning') {
    borderColor = '#f59e0b';
    bgColor = 'rgba(245, 158, 11, 0.15)';
    Icon = AlertTriangle;
    textColor = '#fbbf24';
  }

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '1.5rem',
        right: '1.5rem',
        zIndex: 200,
        backgroundColor: '#121520',
        border: `1px solid ${borderColor}`,
        borderRadius: 10,
        padding: '0.85rem 1.15rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.5)',
        maxWidth: 460,
        animation: 'modalIn 0.2s ease-out',
      }}
    >
      <div
        style={{
          width: 30,
          height: 30,
          borderRadius: 6,
          backgroundColor: bgColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          color: textColor,
        }}
      >
        <Icon size={18} />
      </div>

      <div style={{ flex: 1, fontSize: '0.85rem', color: '#f1f5f9', lineHeight: 1.4 }}>
        {message}
      </div>

      <button
        onClick={onClose}
        style={{
          background: 'transparent',
          border: 'none',
          color: 'var(--text-muted)',
          cursor: 'pointer',
          padding: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
