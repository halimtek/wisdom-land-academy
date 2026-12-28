import type { Metadata } from 'next';
import ResetForm from './reset-form';

export const metadata: Metadata = { robots: { index: false } };

export default function ResetPasswordPage() {
  return <ResetForm />;
}
