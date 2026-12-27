import type { InputHTMLAttributes } from 'react'

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'className'> {
  id: string
  label: string
  onText: (value: string) => void
}

export const TextField = ({ id, label, onText, ...input }: TextFieldProps) => (
  <div>
    <label htmlFor={id} className="text-sm font-medium text-brand-muted">{label}</label>
    <input id={id} {...input} onChange={e => onText(e.target.value)} className="field w-full mt-2" />
  </div>
)

export interface Message { ok: boolean; text: string }

export const MessageText = ({ message }: { message: Message | null }) => message && (
  <p role={message.ok ? 'status' : 'alert'} className={`text-sm font-medium ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>
)
