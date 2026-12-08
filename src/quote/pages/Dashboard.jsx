import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, FileText, Settings, Copy, Trash2 } from 'lucide-react';
import axios, { getApiUrl } from '../quoteApi';
import { useAuth } from '../../context/AuthContext';

export default function Dashboard() {
  const [quotations, setQuotations] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { accountType } = useAuth();
  const isEmployee = accountType === 'employee';

  useEffect(() => {
    fetchQuotations();
  }, []);

  const fetchQuotations = async () => {
    setError('');
    try {
      const API_URL = await getApiUrl();
      const res = await axios.get(`${API_URL}/api/quotations`);
      setQuotations(res.data);
    } catch (error) {
      console.error('Failed to fetch quotations:', error);
      setError(error.message || 'Failed to load quotations.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this quotation? This cannot be undone.')) {
      try {
        const API_URL = await getApiUrl();
        await axios.delete(`${API_URL}/api/quotations/${id}`);
        setQuotations(quotations.filter(q => q._id !== id));
      } catch (error) {
        console.error('Failed to delete quotation:', error);
        alert('Failed to delete quotation.');
      }
    }
  };

  const filteredQuotes = quotations.filter(q => 
    String(q.quoteRefNo ?? '').toLowerCase().includes(search.toLowerCase()) || 
    (q.customer?.clientName && q.customer.clientName.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="quote-dashboard" style={{ padding: '2rem', maxWidth: '1200px', margin: '0 auto' }}>
      <header className="quote-dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold' }}>Quotations Dashboard</h1>
          <p style={{ color: 'var(--text-muted)' }}>Manage your history and create new quotations.</p>
        </div>
        <div className="quote-dashboard-actions" style={{ display: 'flex', gap: '1rem' }}>
          {!isEmployee && <button className="btn btn-outline" onClick={() => navigate('/vhe-q/settings')}>
            <Settings size={16} /> Settings
          </button>}
          {!isEmployee && <button className="btn btn-outline" onClick={() => navigate('/vhe-q/customers')}>
            Customer Directory
          </button>}
          <button className="btn btn-primary" onClick={() => navigate('/vhe-q/create-quotation')}>
            <Plus size={16} /> Create New Quotation
          </button>
        </div>
      </header>

      <div className="section-card">
        {error && <p role="alert" className="error-text" style={{ marginBottom: '1rem' }}>{error}</p>}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              className="form-input" 
              placeholder="Search by Quotation No or Client Name..." 
              style={{ paddingLeft: '40px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading quotations...</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="rate-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Quotation No</th>
                  <th>Client Name</th>
                  <th>Routes Quoted</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuotes.length > 0 ? (
                  filteredQuotes.map((q) => (
                    <tr key={q._id}>
                      <td>{new Date(q.date).toLocaleDateString()}</td>
                      <td style={{ fontWeight: 500 }}>{q.quoteRefNo}</td>
                      <td>{q.customer?.clientName || 'Unknown'}</td>
                      <td>{q.table1?.length || 0} routes</td>
                      <td style={{ textAlign: 'right', display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                        <button className="btn btn-outline" style={{ padding: '0.25rem 0.5rem', fontSize: '12px' }} title="View / Re-print PDF" onClick={() => navigate(`/vhe-q/create-quotation?editId=${q._id}`)}>
                          <FileText size={14} /> View / Print
                        </button>
                        <button className="btn btn-outline" style={{ padding: '0.25rem 0.5rem', fontSize: '12px' }} title="Duplicate" onClick={() => navigate(`/vhe-q/create-quotation?duplicateId=${q._id}`)}>
                          <Copy size={14} />
                        </button>
                        {!isEmployee && <button className="btn btn-outline" style={{ padding: '0.25rem 0.5rem', fontSize: '12px', color: 'red', borderColor: '#fca5a5' }} title="Delete" onClick={() => handleDelete(q._id)}>
                          <Trash2 size={14} />
                        </button>}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                      No quotations found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
