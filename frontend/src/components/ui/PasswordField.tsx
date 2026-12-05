import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  create?: boolean;
  strength?: boolean;
}
export function PasswordField({ label, value, onChange, create, strength }: Props) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const hint = strength
    ? value.length < 12
      ? 'Use 12 to 128 characters'
      : value.length < 16
        ? 'Minimum length met'
        : 'Long passphrase length met'
    : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-control">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={create ? 12 : 1}
          maxLength={128}
          value={value}
          autoComplete={create ? 'new-password' : 'current-password'}
          aria-describedby={hint ? id + '-hint' : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          className="icon-button"
          type="button"
          aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {hint && <small id={id + '-hint'}>{hint}</small>}
    </div>
  );
}
