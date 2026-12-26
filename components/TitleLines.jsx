import styles from './Walkthrough.module.css';

export const missionLines = ['At Lexora, the law is','not treated as theory;','it is applied as','a solution.'];

export default function TitleLines({ lines }) {
  return lines.map((text, index) => (
    <span className={styles.lineMask} key={text}>
      <span style={{ '--row': index }}>{text}{index < lines.length - 1 ? ' ' : ''}</span>
    </span>
  ));
}
