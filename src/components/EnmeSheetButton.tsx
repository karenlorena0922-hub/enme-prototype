import React from 'react';

/** Existing Enme sheet button: Figma family 34:166, primary 34:2 / secondary 34:43. */
export function EnmeSheetButton({ children, secondary = false, onClick, arrow = '/assets/enme-create/arrow-right.svg', autoFocusTarget = false, disabled = false }: {
  children: React.ReactNode; secondary?: boolean; onClick(): void; arrow?: string; autoFocusTarget?: boolean; disabled?: boolean;
}) {
  return <div className="create-conversation-sheet__button-wrap"><button type="button"
    className={'create-conversation-sheet__button create-conversation-sheet__button--' + (secondary ? 'secondary' : 'primary')}
    data-sheet-autofocus={autoFocusTarget || undefined} onClick={onClick} disabled={disabled}>
    <span>{children}</span>{!secondary && arrow && <img src={arrow} alt="" aria-hidden="true" />}
  </button></div>;
}
