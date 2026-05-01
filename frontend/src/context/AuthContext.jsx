import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext({});

export const useAuth = () => useContext(AuthContext);

function clearAuthStorage() {
  [localStorage, sessionStorage].forEach((storage) => {
    Object.keys(storage)
      .filter(key => key.startsWith('sb-') || key.includes('supabase') || key.includes('auth-token'))
      .forEach(key => storage.removeItem(key));
  });
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId) => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          setProfile({ id: userId, role: 'citizen', full_name: 'Unknown User' });
        } else {
          throw error;
        }
      } else {
        setProfile(data);
      }
    } catch (error) {
      console.error('Error fetching profile:', error);
      setProfile({ id: userId, role: 'citizen', full_name: 'Unknown User' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function initAuth() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!mounted) return;
        
        const currentUser = session?.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          await fetchProfile(currentUser.id);
        } else {
          setProfile(null);
          setLoading(false);
        }
      } catch (err) {
        console.error('Session error:', err);
        if (mounted) {
          setUser(null);
          setProfile(null);
          setLoading(false);
        }
      }
    }

    initAuth();

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;
        if (event === 'INITIAL_SESSION') return; // Handled by initAuth

        if (event === 'SIGNED_OUT') {
          setUser(null);
          setProfile(null);
          setLoading(false);
          return;
        }
        
        const currentUser = session?.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          await fetchProfile(currentUser.id);
        } else {
          setProfile(null);
          setLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  async function signUp(email, password, fullName, role = 'citizen') {
    const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
    const res = await fetch(`${BACKEND_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, fullName, role })
    });
    
    if (!res.ok) {
      const errData = await res.json();
      return { error: { message: errData.error || 'Signup failed' } };
    }
    
    // Auto sign in after creating account via backend
    return await signIn(email, password);
  }

  async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { data, error };
  }

  async function signOut() {
    // Immediately clear local state so UI updates instantly
    setUser(null);
    setProfile(null);
    setLoading(false);

    try {
      try {
        if (typeof supabase.auth.stopAutoRefresh === 'function') {
          supabase.auth.stopAutoRefresh();
        }
      } catch (e) {
        // ignore
      }

      await supabase.auth.signOut({ scope: 'global' });
    } catch (err) {
      console.warn('Supabase signOut API call failed, session cleared locally:', err);
    } finally {
      clearAuthStorage();
    }
    return { error: null };
  }

  const value = {
    user,
    profile,
    loading,
    signUp,
    signIn,
    signOut,
    isAdmin: profile?.role === 'admin',
    isAgency: profile?.role === 'agency',
    isCitizen: profile?.role === 'citizen',
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
