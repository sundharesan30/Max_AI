import maxIconUrl from '../../assets/max-icon-256.png'
import maxLogoUrl from '../../assets/max-logo.png'

const VARIANT_CLASS = {
  sidebar: 'max-logo-img is-sidebar',
  collapsed: 'max-icon-img is-collapsed',
  welcome: 'max-logo-img is-welcome',
  auth: 'max-logo-img is-auth',
  splash: 'max-logo-img is-splash',
  avatar: 'max-icon-img is-avatar',
  about: 'max-icon-img is-about',
}

export default function MaxLogo({
  variant = 'full',
  size = 'sidebar',
  alt = 'MAX',
  className = '',
  decorative = false,
}) {
  const src = variant === 'icon' ? maxIconUrl : maxLogoUrl
  const classes = [VARIANT_CLASS[size] || '', className].filter(Boolean).join(' ')
  return (
    <img
      src={src}
      alt={decorative ? '' : alt}
      aria-hidden={decorative ? 'true' : undefined}
      className={classes}
      draggable={false}
    />
  )
}
