import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Building2, Phone, Mail, MapPin } from 'lucide-react';
import axios, { getApiUrl } from '../quoteApi';

export default function Customers() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    fetchCustomers();
  }, []);

  const fetchCustomers = async () => {
    try {
      const API_URL = await getApiUrl();
      const res = await axios.get(`${API_URL}/api/customers`);
      setCustomers(res.data);
    } catch (error) {
      console.error('Failed to fetch customers:', error);
      setError(error.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  };

  const filteredCustomers = customers.filter(c => 
    c.clientName.toLowerCase().includes(search.toLowerCase()) || 
    (c.email && c.email.toLowerCase().includes(search.toLowerCase())) ||
    (c.phone && c.phone.includes(search))
  );

  return (
    <div className="quote-customers" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ArrowLeft size={24} style={{ cursor: 'pointer', color: 'var(--text-main)' }} onClick={() => navigate('/vhe-q')} />
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 'bold' }}>Customer Directory</h1>
            <p style={{ color: 'var(--text-muted)' }}>Manage your saved clients and their details.</p>
          </div>
        </div>
      </header>

      <div className="section-card">
        {error && <p role="alert" className="error-text" style={{ marginBottom: '1rem' }}>{error}</p>}
        <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
          <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input 
            type="text" 
            className="form-input" 
            placeholder="Search by Company Name, Email, or Phone..." 
            style={{ paddingLeft: '40px' }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading customers...</div>
        ) : (
          <div className="quote-customer-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '1rem' }}>
            {filteredCustomers.length > 0 ? (
              filteredCustomers.map((c) => (
                <div key={c._id} style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '1.5rem', backgroundColor: 'var(--bg-color)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1rem' }}>
                    <Building2 size={20} color="var(--primary)" />
                    <h3 style={{ fontWeight: 600, fontSize: '1.1rem', margin: 0 }}>{c.clientName}</h3>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                      <MapPin size={16} style={{ flexShrink: 0, marginTop: '3px' }} />
                      <span style={{ lineHeight: 1.4 }}>{c.address}</span>
                    </div>
                    {c.phone && (
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <Phone size={16} />
                        <span>{c.phone}</span>
                      </div>
                    )}
                    {c.email && (
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <Mail size={16} />
                        <span>{c.email}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                No customers found. Try adjusting your search.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
