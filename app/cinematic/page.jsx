import Walkthrough from '../../components/Walkthrough';
import FinalScene from '../../components/FinalScene';

const title = 'Lexora Advocates & Consultants | Legal Practice Areas in Nagpur';
const description = 'Explore Lexora’s Nagpur practice areas, including litigation, arbitration, property, banking, corporate and family law. Meet the team and find contact details.';
const image = '/cinematic/turnA/s0.webp';

export const metadata = {
  title, description,
  openGraph: { title, description, url: '/cinematic', type: 'website', images: [{ url: image, alt: 'Lexora’s cinematic library walkthrough' }] },
  twitter: { card: 'summary_large_image', title, description, images: [image] },
  alternates: { canonical: '/cinematic' },
  robots: { index: process.env.VERCEL_ENV !== 'preview', follow: true },
  icons: { icon: '/cinematic/ui/icon.png' },
};

export default function Page() {
  return (
    <>
      <Walkthrough />
      <FinalScene />
    </>
  );
}
