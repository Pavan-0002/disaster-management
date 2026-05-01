import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import NotificationBell from './NotificationBell';
import {
  Menu, X, Shield, AlertTriangle, MapPin, FileText,
  LogOut, User, ChevronDown
} from 'lucide-react';

export default function Navbar() {
  const { user, profile, signOut, isAdmin, isAgency } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const profileRef = useRef(null);

  // Close profile dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSignOut = async () => {
    setProfileOpen(false);
    setMobileOpen(false);
    
    // Navigate first, then sign out — prevents flash of authenticated UI
    navigate('/login', { replace: true });
    
    try {
      await signOut();
    } catch (err) {
      console.warn('Sign out error:', err);
    }
    
    toast.success('Signed out successfully');
  };

  const roleColor = isAdmin ? 'text-critical' : isAgency ? 'text-warning' : 'text-advisory';
  const roleBadge = isAdmin ? 'badge-critical' : isAgency ? 'badge-warning' : 'badge-advisory';

  function isActive(path) {
    return location.pathname === path;
  }

  function navLinkClass(path, extraClasses = '') {
    const active = isActive(path);
    return `px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-all duration-200 relative ${
      active 
        ? 'text-accent bg-accent/10' 
        : `text-dark-300 hover:text-dark-100 hover:bg-dark-800 ${extraClasses}`
    }`;
  }

  return (
    <nav className="sticky top-0 z-50 bg-dark-900/80 backdrop-blur-xl border-b border-dark-700/50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 bg-gradient-to-br from-critical to-warning rounded-lg flex items-center justify-center
                          shadow-lg shadow-critical/20 group-hover:shadow-critical/40 group-hover:scale-105 transition-all duration-300">
              <AlertTriangle className="w-5 h-5 text-white" />
            </div>
            <div className="hidden sm:block">
              <span className="text-lg font-bold bg-gradient-to-r from-accent to-accent-light bg-clip-text text-transparent">CrisisNet</span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-1">
            <Link to="/" className={navLinkClass('/')}>
              <MapPin className="w-4 h-4" />
              Dashboard
            </Link>
            {user && (
              <Link to="/report" className={navLinkClass('/report')}>
                <FileText className="w-4 h-4" />
                Report
              </Link>
            )}
            {(isAgency || isAdmin) && (
              <Link to="/agency" className={navLinkClass('/agency', 'text-warning hover:text-yellow-300 hover:bg-warning/10')}>
                <AlertTriangle className="w-4 h-4" />
                Agency Panel
              </Link>
            )}
            {isAdmin && (
              <Link to="/admin" className={navLinkClass('/admin', 'text-critical hover:text-red-300 hover:bg-critical/10')}>
                <Shield className="w-4 h-4" />
                Admin
              </Link>
            )}
          </div>

          {/* Right Section */}
          <div className="flex items-center gap-3">
            {user && <NotificationBell />}
            {user && (
              <button
                onClick={handleSignOut}
                className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl text-dark-300 hover:text-critical hover:bg-critical/10 transition-all text-sm font-medium"
                title="Sign out"
              >
                <LogOut className="w-5 h-5" />
                Sign Out
              </button>
            )}

            {user ? (
              <div className="relative" ref={profileRef}>
                <button
                  onClick={() => setProfileOpen(!profileOpen)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-dark-800 transition-all duration-200"
                >
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-accent to-accent-dark flex items-center justify-center shadow-md">
                    <User className="w-4 h-4 text-white" />
                  </div>
                  <div className="hidden sm:block text-left">
                    <p className="text-sm font-medium text-dark-200 leading-tight">
                      {profile?.full_name || 'User'}
                    </p>
                    <span className={`text-xs ${roleColor} capitalize`}>
                      {profile?.role || 'citizen'}
                    </span>
                  </div>
                  <ChevronDown className={`w-4 h-4 text-dark-400 transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`} />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-dark-800/95 backdrop-blur-xl border border-dark-700 rounded-xl shadow-2xl shadow-black/40 py-1 z-50 animate-slide-up" style={{ animationDuration: '0.15s' }}>
                    <div className="px-4 py-2 border-b border-dark-700">
                      <p className="text-sm text-dark-200">{profile?.full_name}</p>
                      <span className={`${roleBadge} badge mt-1`}>{profile?.role}</span>
                    </div>
                    <button
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-critical hover:bg-dark-700 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="btn-primary text-sm">
                Sign In
              </Link>
            )}

            {/* Mobile menu button */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden p-2 rounded-lg hover:bg-dark-800 text-dark-300"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-dark-700 bg-dark-900/95 backdrop-blur-xl animate-slide-up" style={{ animationDuration: '0.2s' }}>
          <div className="px-4 py-3 space-y-1">
            <Link to="/" onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${isActive('/') ? 'text-accent bg-accent/10' : 'text-dark-300 hover:text-dark-100 hover:bg-dark-800'}`}>
              <MapPin className="w-5 h-5" /> Dashboard
            </Link>
            {user && (
              <Link to="/report" onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${isActive('/report') ? 'text-accent bg-accent/10' : 'text-dark-300 hover:text-dark-100 hover:bg-dark-800'}`}>
                <FileText className="w-5 h-5" /> Submit Report
              </Link>
            )}
            {(isAgency || isAdmin) && (
              <Link to="/agency" onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${isActive('/agency') ? 'text-warning bg-warning/10' : 'text-warning hover:bg-warning/10'}`}>
                <AlertTriangle className="w-5 h-5" /> Agency Panel
              </Link>
            )}
            {isAdmin && (
              <Link to="/admin" onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all ${isActive('/admin') ? 'text-critical bg-critical/10' : 'text-critical hover:bg-critical/10'}`}>
                <Shield className="w-5 h-5" /> Admin Panel
              </Link>
            )}
            {user && (
              <button onClick={handleSignOut}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-critical hover:bg-critical/10 transition-all">
                <LogOut className="w-5 h-5" /> Sign Out
              </button>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
