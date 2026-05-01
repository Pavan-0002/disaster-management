import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AlertTriangle, Mail, Lock, User, Eye, EyeOff, Loader2, Shield, Radio } from 'lucide-react';
import toast from 'react-hot-toast';

export default function Login() {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('citizen');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const { signIn, signUp, user, profile } = useAuth();
  const navigate = useNavigate();

  // Auto-redirect if user already logged in (cached session)
  useEffect(() => {
    if (user && profile) {
      if (profile.role === 'admin') navigate('/admin', { replace: true });
      else if (profile.role === 'agency') navigate('/agency', { replace: true });
      else navigate('/', { replace: true });
    }
  }, [user, profile, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      let result;
      if (isRegister) {
        result = await signUp(email, password, fullName, role);
        if (result.error) throw result.error;
        toast.success('Account created and signed in!');
      } else {
        result = await signIn(email, password);
        if (result.error) throw result.error;
        toast.success('Welcome back!');
      }
      // Navigation will happen via useEffect when user/profile state updates
    } catch (err) {
      toast.error(err.message || 'Authentication failed');
    } finally { setLoading(false); }
  };

  return (
    <div className="login-page min-h-[calc(100vh-64px)] flex items-center justify-center px-4 py-12 relative overflow-hidden">
      {/* Animated background orbs */}
      <div className="login-orb login-orb-1" />
      <div className="login-orb login-orb-2" />
      <div className="login-orb login-orb-3" />

      <div className="w-full max-w-md relative z-10">
        {/* Logo Section */}
        <div className="text-center mb-8 animate-fade-in">
          <div className="relative inline-block mb-5">
            <div className="w-20 h-20 bg-gradient-to-br from-critical via-warning to-critical rounded-2xl flex items-center justify-center mx-auto shadow-2xl shadow-critical/30 rotate-3 hover:rotate-0 transition-transform duration-500">
              <AlertTriangle className="w-10 h-10 text-white drop-shadow-lg" />
            </div>
            <div className="absolute -inset-2 bg-gradient-to-br from-critical/20 to-warning/20 rounded-3xl blur-xl -z-10 animate-pulse-slow" />
            <div className="absolute -top-1 -right-1 w-5 h-5 bg-advisory rounded-full border-2 border-dark-900 flex items-center justify-center">
              <Radio className="w-2.5 h-2.5 text-dark-900" />
            </div>
          </div>
          <h1 className="text-3xl font-extrabold text-dark-100 tracking-tight">
            {isRegister ? 'Join CrisisNet' : 'CrisisNet'}
          </h1>
          <p className="text-sm text-dark-400 mt-2 max-w-xs mx-auto">
            {isRegister
              ? 'Create your account to join the disaster response network'
              : 'Real-time disaster intelligence & response platform'}
          </p>
        </div>

        {/* Form Card */}
        <div className="glass-card p-6 animate-slide-up" style={{ animationDelay: '0.1s' }}>
          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <>
                <div className="animate-slide-up" style={{ animationDelay: '0.15s' }}>
                  <label className="block text-sm font-medium text-dark-300 mb-1.5">Full Name</label>
                  <div className="relative group">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 group-focus-within:text-accent transition-colors" />
                    <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} className="input-field pl-10" placeholder="Your full name" required />
                  </div>
                </div>
                <div className="animate-slide-up" style={{ animationDelay: '0.2s' }}>
                  <label className="block text-sm font-medium text-dark-300 mb-1.5">Role</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'citizen', label: 'Citizen', icon: '👤', activeBg: 'bg-advisory-bg border-advisory text-advisory' },
                      { id: 'agency', label: 'Agency', icon: '🏛️', activeBg: 'bg-warning-bg border-warning text-warning' },
                      { id: 'admin', label: 'Admin', icon: '🛡️', activeBg: 'bg-critical-bg border-critical text-critical' },
                    ].map(r => (
                      <button key={r.id} type="button" onClick={() => setRole(r.id)}
                        className={`py-2.5 px-3 rounded-xl text-sm font-semibold transition-all duration-300 border flex flex-col items-center gap-1 ${role === r.id ? r.activeBg + ' shadow-sm scale-[1.02]' : 'border-dark-700 text-dark-400 hover:border-dark-600 hover:bg-dark-800/50'}`}>
                        <span className="text-lg">{r.icon}</span>
                        <span>{r.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <div className="animate-slide-up" style={{ animationDelay: isRegister ? '0.25s' : '0.15s' }}>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Email</label>
              <div className="relative group">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 group-focus-within:text-accent transition-colors" />
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="input-field pl-10" placeholder="you@example.com" required />
              </div>
            </div>
            <div className="animate-slide-up" style={{ animationDelay: isRegister ? '0.3s' : '0.2s' }}>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Password</label>
              <div className="relative group">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-500 group-focus-within:text-accent transition-colors" />
                <input type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} className="input-field pl-10 pr-10" placeholder="••••••••" required minLength={6} />
                <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-dark-500 hover:text-dark-300 transition-colors">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading}
              className="w-full py-3 rounded-xl font-bold text-white bg-gradient-to-r from-accent via-accent-dark to-accent shadow-lg shadow-accent/25 hover:shadow-accent/40 hover:scale-[1.02] active:scale-[0.98] transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 animate-slide-up"
              style={{ animationDelay: isRegister ? '0.35s' : '0.25s' }}>
              {loading && <Loader2 className="w-5 h-5 animate-spin" />}
              {loading ? 'Please wait...' : (
                <>
                  <Shield className="w-5 h-5" />
                  {isRegister ? 'Create Account' : 'Sign In'}
                </>
              )}
            </button>
          </form>
          <div className="mt-5 text-center animate-fade-in" style={{ animationDelay: '0.4s' }}>
            <button onClick={() => setIsRegister(!isRegister)} className="text-sm text-accent hover:text-accent-light transition-colors">
              {isRegister ? 'Already have an account? Sign In' : "Don't have an account? Register"}
            </button>
          </div>
        </div>

        {/* Bottom attribution */}
        <p className="text-center text-[11px] text-dark-500 mt-6 animate-fade-in" style={{ animationDelay: '0.5s' }}>
          Powered by Supabase · Real-time alerts · India-focused
        </p>
      </div>
    </div>
  );
}
