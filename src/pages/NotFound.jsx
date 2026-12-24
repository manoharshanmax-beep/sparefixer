import { Empty, useSeo } from '../components/ui.jsx';
export default function NotFound({ title = 'We could not find that page', text = 'The link may be old or mistyped.', to = '/', action = 'Go to the homepage' }) {
  useSeo(title, '', { index: false });
  return <div className="wrap page"><Empty top title={title} to={to} action={action}>{text}</Empty></div>;
}
