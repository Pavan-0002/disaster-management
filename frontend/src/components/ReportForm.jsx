import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { MapPin, Upload, Loader2, Camera, Mail, CheckCircle } from 'lucide-react';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
const INDIA_ONLY = import.meta.env.VITE_LOCATION_INDIA_ONLY === 'true';

function warn(msg) {
  toast(msg, { icon: '⚠️' });
}

async function reverseGeocodeNominatim(lat, lon) {
  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));
  url.searchParams.set('zoom', '10');
  url.searchParams.set('addressdetails', '1');

  const res = await fetch(url.toString(), {
    headers: {
      'Accept': 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Reverse geocoding failed (${res.status})`);
  return await res.json();
}

export default function ReportForm() {
  const { user } = useAuth();
  const [form, setForm] = useState({ title: '', description: '', latitude: '', longitude: '' });
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [otpEmail, setOtpEmail] = useState(user?.email || '');
  const [otpToken, setOtpToken] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);

  useEffect(() => {
    if (user?.email && !otpEmail) setOtpEmail(user.email);
    if (user?.email && otpEmail === user.email) {
      setOtpVerified(true);
    }
  }, [user?.email, otpEmail]);

  const setMumbaiFallback = () => {
    setForm(f => ({ ...f, latitude: '19.076000', longitude: '72.877700' }));
    toast.success('Mumbai fallback location added');
  };

  const sendOtp = async () => {
    if (!otpEmail) { toast.error('Enter an email first'); return; }
    setOtpLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: otpEmail,
        options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      setOtpSent(true);
      toast.success('OTP sent to your email');
    } catch (err) {
      toast.error(err.message || 'Failed to send OTP');
    } finally {
      setOtpLoading(false);
    }
  };

  const verifyOtp = async () => {
    if (!otpToken) { toast.error('Enter the OTP from your email'); return; }
    setOtpLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: otpEmail,
        token: otpToken,
        type: 'email',
      });
      if (error) throw error;
      setOtpVerified(true);
      toast.success('Email verified');
    } catch (err) {
      toast.error(err.message || 'OTP verification failed');
    } finally {
      setOtpLoading(false);
    }
  };

  const detectGPS = () => {
    if (!navigator.geolocation) { 
      toast.error('Geolocation not supported'); 
      setMumbaiFallback();
      return; 
    }
    setGpsLoading(true);
    
    const successCb = (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      setForm(f => ({ ...f, latitude: lat, longitude: lng }));
      setGpsLoading(false);
      toast.success(`Location detected! (${lat}, ${lng})`);
    };

    const errorCb = (err) => {
      setGpsLoading(false);
      console.warn('GPS Error:', err.code, err.message);
      
      let errorMsg = 'Location access denied';
      if (err.code === 1) errorMsg = 'Location permission denied';
      else if (err.code === 2) errorMsg = 'Location unavailable';
      else if (err.code === 3) errorMsg = 'Location request timed out';
      
      toast.error(`${errorMsg}. Using Mumbai fallback.`);
      setMumbaiFallback();
    };

    // Try with high accuracy first
    navigator.geolocation.getCurrentPosition(successCb, errorCb, { 
      enableHighAccuracy: true, 
      timeout: 15000, 
      maximumAge: 60000 
    });
  };

  const handleFile = (e) => {
    const f = e.target.files[0];
    if (f) { setFile(f); setPreview(URL.createObjectURL(f)); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title) { toast.error('Title is required'); return; }
    if (!otpVerified) { toast.error('Verify your email OTP before submitting'); return; }
    setSubmitting(true);
    try {
      let latitude = form.latitude ? Number.parseFloat(form.latitude) : null;
      let longitude = form.longitude ? Number.parseFloat(form.longitude) : null;

      if ((form.latitude && !Number.isFinite(latitude)) || (form.longitude && !Number.isFinite(longitude))) {
        warn('Invalid location format. Submitting without GPS coordinates.');
        latitude = null;
        longitude = null;
      }

      if (latitude != null && longitude != null) {
        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
          warn('Invalid location range. Submitting without GPS coordinates.');
          latitude = null;
          longitude = null;
        }
      }

      if (latitude != null && longitude != null) {
        try {
          const geo = await reverseGeocodeNominatim(latitude, longitude);
          const cc = geo?.address?.country_code ? String(geo.address.country_code).toLowerCase() : null;
          if (cc && cc !== 'in') {
            const msg = 'Location appears to be outside India. Please verify your coordinates.';
            if (INDIA_ONLY) {
              warn(`${msg} Submitting without GPS coordinates.`);
              latitude = null;
              longitude = null;
            } else {
              warn(msg);
            }
          }
        } catch (geoErr) {
          warn('Could not validate location online. Submitting with provided coordinates.');
          console.warn('Reverse geocoding error:', geoErr);
        }
      }

      let mediaUrl = null;
      if (file) {
        const ext = file.name.split('.').pop();
        const path = `reports/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('report-media').upload(path, file);
        if (upErr) {
          toast.error('Photo upload failed, submitting text report only');
        } else {
          const { data: { publicUrl } } = supabase.storage.from('report-media').getPublicUrl(path);
          mediaUrl = publicUrl;
        }
      }
      const res = await fetch(`${BACKEND_URL}/api/reports`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submitted_by: user?.id || null,
          reporter_email: otpEmail,
          otp_verified: otpVerified,
          title: form.title,
          description: form.description,
          media_url: mediaUrl,
          latitude,
          longitude
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Submit failed');
      }
      toast.success('Report submitted successfully!');
      setForm({ title: '', description: '', latitude: '', longitude: '' }); setFile(null); setPreview(null); setOtpToken('');
    } catch (err) { toast.error(err.message || 'Failed to submit report'); }
    finally { setSubmitting(false); }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="p-4 rounded-xl border border-dark-700 bg-dark-900/50 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <label className="block text-sm font-medium text-dark-300 mb-1.5">Email OTP Verification *</label>
            <p className="text-xs text-dark-500">Reports unlock only after Supabase email OTP verification.</p>
          </div>
          {otpVerified && <span className="badge bg-advisory-bg text-advisory flex items-center gap-1"><CheckCircle className="w-3 h-3" /> Verified</span>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
          <input
            type="email"
            value={otpEmail}
            onChange={e => { setOtpEmail(e.target.value); setOtpVerified(false); setOtpSent(false); }}
            className="input-field"
            placeholder="you@example.com"
            disabled={otpVerified}
          />
          <button type="button" onClick={sendOtp} disabled={otpLoading || otpVerified} className="btn-outline flex items-center justify-center gap-2">
            {otpLoading && !otpSent ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
            Send OTP
          </button>
        </div>
        {otpSent && !otpVerified && (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={otpToken}
              onChange={e => setOtpToken(e.target.value.trim())}
              className="input-field"
              placeholder="Enter 6-digit OTP"
            />
            <button type="button" onClick={verifyOtp} disabled={otpLoading} className="btn-primary flex items-center justify-center gap-2">
              {otpLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Verify
            </button>
          </div>
        )}
      </div>
      <div>
        <label className="block text-sm font-medium text-dark-300 mb-1.5">Title *</label>
        <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className="input-field" placeholder="Brief description of the incident" />
      </div>
      <div>
        <label className="block text-sm font-medium text-dark-300 mb-1.5">Description</label>
        <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="input-field min-h-[100px] resize-y" placeholder="Detailed description..." />
      </div>
      <div>
        <label className="block text-sm font-medium text-dark-300 mb-1.5">Location</label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input type="number" step="any" value={form.latitude} onChange={e => setForm(f => ({ ...f, latitude: e.target.value }))} className="input-field flex-1" placeholder="Latitude" />
          <input type="number" step="any" value={form.longitude} onChange={e => setForm(f => ({ ...f, longitude: e.target.value }))} className="input-field flex-1" placeholder="Longitude" />
          <button type="button" onClick={detectGPS} disabled={gpsLoading} className="btn-outline flex items-center justify-center gap-2 whitespace-nowrap">
            {gpsLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
            GPS
          </button>
          <button type="button" onClick={setMumbaiFallback} className="btn-outline flex items-center justify-center gap-2 whitespace-nowrap">
            Mumbai
          </button>
        </div>
        <p className="text-xs text-dark-500 mt-2">If browser GPS is blocked, use the Mumbai fallback or enter coordinates manually.</p>
      </div>
      <div>
        <label className="block text-sm font-medium text-dark-300 mb-1.5">Photo Evidence</label>
        <div className="border-2 border-dashed border-dark-700 rounded-xl p-6 text-center hover:border-dark-600 transition-colors cursor-pointer" onClick={() => document.getElementById('file-input').click()}>
          {preview ? (<img src={preview} alt="Preview" className="max-h-48 mx-auto rounded-lg" />) : (<div className="flex flex-col items-center gap-2 text-dark-500"><Camera className="w-8 h-8" /><p className="text-sm">Click to upload photo</p></div>)}
          <input id="file-input" type="file" accept="image/*" onChange={handleFile} className="hidden" />
        </div>
      </div>
      <button type="submit" disabled={submitting || !otpVerified} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
        {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
        {submitting ? 'Submitting...' : 'Submit Report'}
      </button>
    </form>
  );
}
