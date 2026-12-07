import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, Settings as SettingsIcon } from 'lucide-react';
import axios, { getApiUrl } from '../quoteApi';

export default function Settings() {
  const [defaultTerms, setDefaultTerms] = useState('');
  const [authorizedSignatory, setAuthorizedSignatory] = useState('');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const API_URL = await getApiUrl();
      const res = await axios.get(`${API_URL}/api/settings`);
      if (res.data) {
        setDefaultTerms(res.data.defaultTerms.join('\n'));
        setAuthorizedSignatory(res.data.authorizedSignatory);
      }
    } catch (error) {
      console.error('Failed to fetch settings:', error);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const API_URL = await getApiUrl();
      await axios.post(`${API_URL}/api/settings`, {
        defaultTerms: defaultTerms.split('\n').filter(t => t.trim() !== ''),
        authorizedSignatory
      });
      alert('Settings saved successfully!');
    } catch (error) {
      alert('Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '2rem' }}>
        <ArrowLeft size={24} style={{ cursor: 'pointer', color: 'var(--text-main)' }} onClick={() => navigate('/vhe-q')} />
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold' }}>Company Settings</h1>
          <p style={{ color: 'var(--text-muted)' }}>Manage defaults for PDF generation.</p>
        </div>
      </header>

      <form onSubmit={handleSave} className="section-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border-color)' }}>
          <SettingsIcon size={20} color="var(--primary)" />
          <h3 style={{ margin: 0, fontWeight: 600 }}>Quotation Defaults</h3>
        </div>

        <div className="form-group">
          <label className="form-label">Authorized Signatory Name</label>
          <input 
            type="text" 
            className="form-input" 
            value={authorizedSignatory}
            onChange={(e) => setAuthorizedSignatory(e.target.value)}
            placeholder="e.g. For Veer Hanuman Express"
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label">Default Terms & Conditions</label>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
            Enter each term on a new line. These will auto-fill when you create a new quotation.
          </p>
          <textarea 
            className="form-input" 
            rows="10" 
            value={defaultTerms}
            onChange={(e) => setDefaultTerms(e.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving} style={{ marginTop: '1rem' }}>
          <Save size={16} /> {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}
