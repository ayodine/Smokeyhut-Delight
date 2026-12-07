import React from 'react';

export default function PaystackIcon({ size = 20, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="3" width="18" height="3.5" rx="1.75" fill="currentColor" />
      <rect x="2" y="8.5" width="20" height="3.5" rx="1.75" fill="currentColor" />
      <rect x="2" y="14" width="18" height="3.5" rx="1.75" fill="currentColor" />
      <rect x="2" y="19.5" width="10" height="3.5" rx="1.75" fill="currentColor" />
    </svg>
  );
}
