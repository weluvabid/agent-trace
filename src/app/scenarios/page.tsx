import { redirect } from 'next/navigation';

// Keep old bookmarks working while the simulation presets live in the Execution Explorer.
export default function ScenariosPage() {
  redirect('/');
}
