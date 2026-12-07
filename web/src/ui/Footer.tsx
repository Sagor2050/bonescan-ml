import BrandMark from './BrandMark.tsx'
import styles from './Footer.module.css'
import { MODEL_SOURCES } from './modelSources.ts'

const REPOSITORY = 'https://github.com/Sagor2050/bonescan-ml'
const TEAM_NAME = 'The White Coats'
const DEVELOPERS = ['Aliz', 'Jennifer', 'Justin', 'Sagor']
const MODEL_NOTES = `${REPOSITORY}/blob/main/web/public/shared/models/README.md`
const LINKS = [
  { label: 'Source code', href: REPOSITORY },
  {
    label: 'Requirements',
    href: `${REPOSITORY}/blob/main/docs/requirements.pdf`,
  },
  {
    label: 'Project plan',
    href: `${REPOSITORY}/blob/main/docs/project-plan.pdf`,
  },
]

// On every screen, so the path back to the care team is never out of reach.
function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.about}>
        <span className={styles.brand}>
          <BrandMark />
        </span>
        <p>
          BoneScan3D shows what your report says and where it points. It is not
          a medical device and does not give medical advice. Ask your care team
          about your results and your care.
        </p>
        <p>A student project for CISC 3171, Fall 2026.</p>
      </div>

      <section className={styles.column} aria-labelledby="footer-team">
        <h2 id="footer-team">Team</h2>
        <p className={styles.team}>{TEAM_NAME}</p>
        <ul className={styles.names}>
          {DEVELOPERS.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </section>

      {/* The credit lines Z-Anatomy asks for, and what we changed (#40). */}
      <section
        className={`${styles.column} ${styles.model}`}
        aria-labelledby="footer-model"
      >
        <h2 id="footer-model">3D model</h2>
        <ul>
          <li>
            <a href={MODEL_SOURCES.zAnatomy}>Z-Anatomy</a>, the libre 3D atlas
            of anatomy, <a href={MODEL_SOURCES.ccBySa4}>CC BY-SA 4.0</a>
          </li>
          <li>
            <a href={MODEL_SOURCES.bodyParts3d}>BodyParts3D</a>, The Database
            Center for Life Science,{' '}
            <a href={MODEL_SOURCES.ccBySa21Japan}>CC BY-SA 2.1 Japan</a>
          </li>
          <li>
            Changed for BoneScan3D: we kept only the bones it covers and renamed
            them. Our copy is shared under the same license.{' '}
            <a href={MODEL_NOTES}>What we changed</a>
          </li>
        </ul>
      </section>

      <nav className={styles.column} aria-labelledby="footer-links">
        <h2 id="footer-links">Project</h2>
        <ul>
          {LINKS.map(({ label, href }) => (
            <li key={label}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  )
}

export default Footer
