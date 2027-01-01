import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { mediaUrl } from '../lib/api';
import tirurLogo from '../img/images (10).jpg';

const NAV_LINKS = [
  { href: '/',          label: 'Home' },
  { href: '/about',     label: 'About' },
  { href: '/directory', label: 'Directory' },
  { href: '/jobs',      label: 'Careers' },
  // { href: '/news',      label: 'News' },
  // { href: '/offers',    label: 'Offers' },
  { href: '/list-business', label: 'List Your Business', badge: 'FREE' },
];

export default function Header() {
  const location                  = useLocation();
  const [menuOpen, setMenu]       = useState(false);
  const [profileOpen, setProfile] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const profileRef                = useRef(null);
  const { user, isLoggedIn, logout, dashboardPath, roleLabel } = useAuth();

  useEffect(() => {
    setAvatarError(false);
  }, [user?.profileImage]);

  useEffect(() => {
    setMenu(false);
    setProfile(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!profileOpen) return undefined;

    const handlePointerDown = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfile(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setProfile(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  const isActive = (href) => {
    if (href === '/') return location.pathname === '/';
    return location.pathname.startsWith(href);
  };

  const userName    = user?.name || 'User';
  const userInitial = userName.charAt(0).toUpperCase();
  const userAvatarSrc = user?.profileImage && !avatarError ? mediaUrl(user.profileImage) : '';

  const renderAvatar = (extraClass = '') => (
    <span className={`role-avatar${extraClass ? ` ${extraClass}` : ''}`} aria-hidden="true">
      {userAvatarSrc ? (
        <img
          src={userAvatarSrc}
          alt=""
          className="role-avatar-img"
          onError={() => setAvatarError(true)}
        />
      ) : (
        userInitial
      )}
    </span>
  );

  // Role-specific dashboard link
  const dashLinks = isLoggedIn ? [
    { href: dashboardPath(), label: `My ${roleLabel()}` },
  ] : [];

  return (
    <>
      <header className="site-header" role="banner">
        <div className="container">
          {/* Brand */}
          <Link to="/" className="brand" aria-label="Tirur Chamber of Commerce — Home">
            <img
              src={tirurLogo}
              alt="Tirur Chamber of Commerce logo"
              width={36}
              height={36}
              className="brand-logo"
            />
            <span className="brand-text">
              Tirur Chamber of Commerce
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="nav-desktop" aria-label="Main navigation">
            <ul role="list">
              {NAV_LINKS.map(({ href, label, badge }) => (
                <li key={href}>
                  <Link to={href} className={isActive(href) ? 'active' : ''}>
                    {label}
                    {badge && <span className="nav-badge">{badge}</span>}
                  </Link>
                </li>
              ))}
              {dashLinks.map(({ href, label }) => (
                <li key={href}>
                  <Link to={href} className={isActive(href) ? 'active' : ''}>{label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* Header actions */}
          <div className="header-actions">
            {isLoggedIn ? (
              <div className="profile-menu hide-mobile" ref={profileRef}>
                <button
                  type="button"
                  className={`profile-trigger${profileOpen ? ' active' : ''}`}
                  onClick={() => setProfile((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  aria-label="Open profile menu"
                >
                  {renderAvatar()}
                  <span className="profile-trigger-label">Profile</span>
                  <span className={`profile-chevron${profileOpen ? ' open' : ''}`} aria-hidden="true">
                    ▾
                  </span>
                </button>

                {profileOpen && (
                  <div className="profile-dropdown" role="menu" aria-label="Profile options">
                    <div className="profile-dropdown-header">
                      {renderAvatar('role-avatar-lg')}
                      <div className="profile-dropdown-user">
                        <strong className="profile-dropdown-name">{userName}</strong>
                        <span className="profile-dropdown-role">
                          {roleLabel()}
                          {user?.email ? ` · ${user.email}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="profile-dropdown-divider" />

                    <Link
                      to={dashboardPath()}
                      className={`profile-dropdown-item${isActive(dashboardPath()) ? ' active' : ''}`}
                      role="menuitem"
                      onClick={() => setProfile(false)}
                    >
                      <span aria-hidden="true">👤</span>
                      <span>My {roleLabel()}</span>
                    </Link>

                    <Link
                      to="/membership"
                      className={`profile-dropdown-item${isActive('/membership') ? ' active' : ''}`}
                      role="menuitem"
                      onClick={() => setProfile(false)}
                    >
                      <span aria-hidden="true">🎖️</span>
                      <span>Apply Chamber Membership</span>
                    </Link>

                    <div className="profile-dropdown-divider" />

                    <button
                      type="button"
                      className="profile-dropdown-item profile-dropdown-logout"
                      role="menuitem"
                      onClick={() => {
                        setProfile(false);
                        logout();
                      }}
                    >
                      <span aria-hidden="true">🚪</span>
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="btn btn-primary btn-sm">Login</Link>
            )}

            <button
              className="hamburger"
              onClick={() => setMenu(true)}
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
            >
              <span /><span /><span />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile slide menu */}
      <div
        id="mobile-menu"
        className={`mobile-overlay${menuOpen ? ' open' : ''}`}
        onClick={(e) => { if (e.target === e.currentTarget) setMenu(false); }}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
      >
        <nav className="mobile-panel">
          <div className="mobile-panel-header">
            <Link to="/" className="brand" onClick={() => setMenu(false)}>
              <img src={tirurLogo} alt="" width={28} height={28} className="brand-logo" />
              <span className="brand-text" style={{ fontSize: 14 }}>Tirur Chamber of Commerce</span>
            </Link>
            <button
              className="mobile-panel-close"
              onClick={() => setMenu(false)}
              aria-label="Close menu"
            >✕</button>
          </div>

          <div className="mobile-nav">
            {NAV_LINKS.map(({ href, label }) => (
              <Link
                key={href}
                to={href}
                className={isActive(href) ? 'active' : ''}
                onClick={() => setMenu(false)}
              >
                {label}
              </Link>
            ))}
            {dashLinks.map(({ href, label }) => (
              <Link
                key={href}
                to={href}
                className={isActive(href) ? 'active' : ''}
                onClick={() => setMenu(false)}
              >
                {label}
              </Link>
            ))}
          </div>

          <div className="mobile-panel-footer">
            {isLoggedIn ? (
              <>
                <div className="role-pill" style={{ justifyContent: 'center' }}>
                  {renderAvatar()}
                  <span>{userName} · {roleLabel()}</span>
                </div>
                <Link
                  to="/membership"
                  className="btn btn-primary btn-block"
                  onClick={() => setMenu(false)}
                >
                  Apply Chamber Membership
                </Link>
                <button
                  className="btn btn-outline btn-block"
                  onClick={() => { logout(); setMenu(false); }}
                >
                  Logout
                </button>
              </>
            ) : (
              <Link to="/login" className="btn btn-primary btn-block" onClick={() => setMenu(false)}>
                Login / Register
              </Link>
            )}
          </div>
        </nav>
      </div>
    </>
  );
}
