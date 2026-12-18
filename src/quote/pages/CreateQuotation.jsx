import React, { useEffect, useState } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { useNavigate, useLocation } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { ArrowLeft, Save, Printer, Plus, Trash2 } from 'lucide-react';
import axios, { getApiUrl } from '../quoteApi';
import PDFTemplate from '../components/PDFTemplate';
import CityAutocomplete from '../../components/CityAutocomplete';
import { exportQuotationPdf } from '../exportPdf';
import { useAuth } from '../../context/AuthContext';

const quotationSchema = z.object({
  quotationNo: z.string().min(1, 'Quotation number is required'),
  date: z.string().min(1, 'Date is required'),
  customer: z.object({
    name: z.string().min(1, 'Customer Name is required'),
    address: z.string().min(1, 'Address is required'),
    email: z.string().email('Invalid email').optional().or(z.literal('')),
    phone: z.string().optional()
  }),
  rates: z.array(z.object({
    routeFrom: z.string().min(1, 'Required'),
    routeTo: z.string().min(1, 'Required'),
    loadWeight: z.string().min(1, 'Required'),
    rate: z.number().min(0),
    unit: z.string().min(1, 'Required'),
    remarks: z.string().optional()
  })).min(1, 'At least one rate is required'),
  termsAndConditions: z.string().min(1, 'Terms are required')
});

const defaultTerms = `1. All rates mentioned are exclusive of taxes.
2. Charges for loading and unloading are additional unless expressly included.
3. Payment Terms;- 30 DAYS.
4. Estimated Transit Duration: __________.
5. Validity of Quotation: 365 days.`;

export default function CreateQuotation() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accountType } = useAuth();
  const isEmployee = accountType === 'employee';
  const existingId = new URLSearchParams(location.search).get('editId');
  const readOnlyExisting = isEmployee && Boolean(existingId);
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loadError, setLoadError] = useState('');
  
  const { register, control, handleSubmit, watch, setValue, getValues, formState: { errors } } = useForm({
    resolver: zodResolver(quotationSchema),
    defaultValues: {
      quotationNo: 'Loading...',
      date: new Date().toISOString().substring(0, 10),
      customer: { name: '', address: '', email: '', phone: '' },
      rates: [{ routeFrom: 'BHIWANDI', routeTo: '', loadWeight: '', rate: 0, unit: 'PER KGS', remarks: '' }],
      termsAndConditions: defaultTerms,
      authorizedSignatory: 'For Veer Hanuman Express'
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "rates"
  });

  const watchAllFields = watch();

  useEffect(() => {
    let active = true;
    const initForm = async () => {
      try {
      const API_URL = await getApiUrl();
        
        // 1. Fetch Next Quotation No (Only if not editing)
        const searchParams = new URLSearchParams(location.search);
        const editId = searchParams.get('editId');
        
        let nextQuotationNo;
        if (!editId) {
          const noRes = await axios.get(`${API_URL}/api/quotations/next-number`);
          if (!active) return;
          nextQuotationNo = noRes.data.quotationNo;
          setValue('quotationNo', nextQuotationNo);
        }

        // 2. Fetch Settings
        if (!isEmployee) {
          const setRes = await axios.get(`${API_URL}/api/settings`);
          if (!active) return;
          if (setRes.data) {
            if (setRes.data.defaultTerms) setValue('termsAndConditions', setRes.data.defaultTerms.join('\n'));
            if (setRes.data.authorizedSignatory) setValue('authorizedSignatory', setRes.data.authorizedSignatory);
          }
        }

        // 3. Check for Duplicate ID or Edit ID
        const searchParams2 = new URLSearchParams(location.search);
        const duplicateId = searchParams2.get('duplicateId');
        const editId2 = searchParams2.get('editId');
        const targetId = duplicateId || editId2;
        
        if (targetId) {
          const dupRes = await axios.get(`${API_URL}/api/quotations/${targetId}`);
          if (!active) return;
          const old = dupRes.data;
          
          if (editId2) {
            setValue('quotationNo', String(old.quoteRefNo ?? ''));
            setValue('date', new Date(old.date).toISOString().substring(0, 10));
          }

          if (old.customer) {
            setValue('customer.name', old.customer.clientName);
            setValue('customer.address', old.customer.address || '');
            setValue('customer.email', old.customer.email || '');
            setValue('customer.phone', old.customer.phone || '');
          }
          
          if (old.table1 && old.table1.length > 0) {
            const parsedRates = old.table1.map(r => {
              const [rateVal, ...unitArr] = r.rate ? r.rate.split(' ') : ['0', 'PER', 'KGS'];
              return {
                routeFrom: r.routeFrom,
                routeTo: r.routeTo,
                loadWeight: r.loadWeight,
                rate: parseFloat(rateVal) || 0,
                unit: unitArr.join(' ') || 'PER KGS',
                remarks: r.remarks || ''
              };
            });
            // Reset rates field array with the old rates
            setValue('rates', parsedRates);
          }
        }
      } catch (err) {
        console.error('Error initializing form:', err);
        if (active) setLoadError(err.message || 'Could not load quotation details.');
      }
    };
    initForm();
    return () => { active = false; };
  }, [setValue, location.search]);

  const saveDraft = () => {
    localStorage.setItem('vhe_q_draft', JSON.stringify(getValues()));
    alert('Draft saved on this device.');
  };

  // Customer Auto-fill search
  useEffect(() => {
    const searchCustomers = async () => {
      const q = watchAllFields.customer?.name;
      if (!q || q.length < 2) {
        setSearchResults([]);
        setShowDropdown(false);
        return;
      }
      try {
        const API_URL = await getApiUrl();
        const res = await axios.get(`${API_URL}/api/customers/search?q=${encodeURIComponent(q)}`);
        // Filter out exact matches so we don't show dropdown if they just clicked it
        const exactMatch = res.data.find(c => c.clientName === q);
        if (exactMatch && res.data.length === 1) {
          setShowDropdown(false);
        } else {
          setSearchResults(res.data);
          setShowDropdown(res.data.length > 0);
        }
      } catch (err) {
        console.error('Failed to search customers', err);
      }
    };
    
    const delayDebounceFn = setTimeout(() => {
      searchCustomers();
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [watchAllFields.customer?.name]);

  const handleSelectCustomer = (c) => {
    setValue('customer.name', c.clientName);
    setValue('customer.address', c.address || '');
    setValue('customer.email', c.email || '');
    setValue('customer.phone', c.phone || '');
    setShowDropdown(false);
  };

  const handlePrint = async (data) => {
    if (loadError) return;
    try {
      const API_URL = await getApiUrl();
      const searchParams = new URLSearchParams(location.search);
      const editId = searchParams.get('editId');
      
      if (editId && !isEmployee) {
        await axios.put(`${API_URL}/api/quotations/${editId}`, data);
      } else if (!editId) {
        await axios.post(`${API_URL}/api/quotations`, data);
      }
      localStorage.removeItem('vhe_q_draft');
      console.log('Quotation successfully saved to database.');
    } catch (error) {
      console.error('Error saving quotation:', error);
      alert('Failed to save quotation to the database.');
      return; // Stop if it didn't save properly
    }

    try {
      const message = await exportQuotationPdf(data.quotationNo);
      if (message) alert(message);
    } catch (error) {
      console.error('Failed to generate PDF:', error);
      alert('Quotation saved, but PDF generation failed: ' + error.message);
    }
  };

  return (
    <div className={readOnlyExisting ? 'app-container employee-quotation-view' : 'app-container'}>
      <div className="split-pane">
        
        {/* Left Pane - Form */}
        <div className="pane-left">
          <header className="page-header">
            <div className="header-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ArrowLeft size={20} style={{ cursor: 'pointer' }} onClick={() => navigate('/vhe-q')} />
              Create Quotation
            </div>
            <div className="header-actions">
              {!readOnlyExisting && <button type="button" className="btn btn-outline" onClick={saveDraft}><Save size={16} /> Save Draft</button>}
              <button type="button" className="btn btn-primary" disabled={Boolean(loadError)} onClick={handleSubmit(handlePrint)}><Printer size={16} /> {readOnlyExisting ? 'Generate PDF' : 'Save & Generate PDF'}</button>
            </div>
          </header>

          <div className="form-scroll-area">
            {loadError && <p role="alert" className="error-text" style={{ marginBottom: '1rem' }}>{loadError}</p>}
            <form onSubmit={handleSubmit(handlePrint)}>
              
              <div className="section-card">
                <h3 className="section-title">Quotation Details</h3>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Quotation No.</label>
                    <input className="form-input" {...register('quotationNo')} />
                    {errors.quotationNo && <span className="error-text">{errors.quotationNo.message}</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">Date</label>
                    <input type="date" className="form-input" {...register('date')} />
                  </div>
                </div>
              </div>

              <div className="section-card">
                <h3 className="section-title">Customer Details</h3>
                <div className="form-group" style={{ position: 'relative' }}>
                  <label className="form-label">Company Name</label>
                  <input 
                    className="form-input" 
                    placeholder="e.g. R R INNOVATIVE PVT LTD" 
                    {...register('customer.name')} 
                    onFocus={() => { if(searchResults.length > 0) setShowDropdown(true); }}
                  />
                  {errors.customer?.name && <span className="error-text">{errors.customer.name.message}</span>}
                  
                  {/* Autocomplete Dropdown */}
                  {showDropdown && searchResults.length > 0 && (
                    <div style={{
                      position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
                      backgroundColor: 'var(--panel-bg)', border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-md)', maxHeight: '200px', overflowY: 'auto'
                    }}>
                      {searchResults.map(c => (
                        <div 
                          key={c._id} 
                          style={{ padding: '10px', cursor: 'pointer', borderBottom: '1px solid var(--border-color)' }}
                          onClick={() => handleSelectCustomer(c)}
                          onMouseEnter={(e) => e.target.style.backgroundColor = 'var(--secondary)'}
                          onMouseLeave={(e) => e.target.style.backgroundColor = 'transparent'}
                        >
                          <div style={{ fontWeight: 600 }}>{c.clientName}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{c.address.substring(0, 50)}...</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="form-group">
                  <label className="form-label">Address</label>
                  <textarea className="form-input" rows="2" {...register('customer.address')} />
                </div>
                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">Email</label>
                    <input type="email" className="form-input" {...register('customer.email')} />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Phone</label>
                    <input className="form-input" {...register('customer.phone')} />
                  </div>
                </div>
              </div>

              <div className="section-card">
                <h3 className="section-title">Schedule of Charges</h3>
                <div style={{ overflowX: 'auto' }}>
                  <table className="rate-table" style={{ minWidth: '800px' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '40px' }}>S.No</th>
                        <th>Route From</th>
                        <th>Route To</th>
                        <th>Load/Weight</th>
                        <th style={{ width: '80px' }}>Rate (₹)</th>
                        <th style={{ width: '100px' }}>Unit</th>
                        <th>Remarks</th>
                        <th style={{ width: '50px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {fields.map((field, index) => (
                        <tr key={field.id}>
                          <td>{index + 1}</td>
                          <td>
                            <Controller control={control} name={`rates.${index}.routeFrom`} render={({ field }) => <CityAutocomplete id={`quotation-route-from-${index}`} placeholder="From" value={field.value || ''} onChange={field.onChange} disabled={readOnlyExisting} minChars={2} />} />
                          </td>
                          <td>
                            <Controller control={control} name={`rates.${index}.routeTo`} render={({ field }) => <CityAutocomplete id={`quotation-route-to-${index}`} placeholder="To" value={field.value || ''} onChange={field.onChange} disabled={readOnlyExisting} minChars={2} />} />
                          </td>
                          <td>
                            <textarea className="form-input" rows="2" placeholder="e.g. 3 MT TO 12 MT BAGS..." {...register(`rates.${index}.loadWeight`)} />
                          </td>
                          <td>
                            <input type="number" step="0.01" className="form-input" {...register(`rates.${index}.rate`, { valueAsNumber: true })} />
                          </td>
                          <td>
                            <input className="form-input" placeholder="PER KGS" {...register(`rates.${index}.unit`)} />
                          </td>
                          <td>
                            <textarea className="form-input" rows="2" placeholder="PICKUP MY SIDE" {...register(`rates.${index}.remarks`)} />
                          </td>
                          <td>
                            <button type="button" className="btn btn-danger" onClick={() => remove(index)} style={{ padding: '0.5rem' }}>
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {errors.rates && <span className="error-text" style={{display: 'block', marginBottom: '1rem'}}>{errors.rates.message}</span>}
                <button type="button" className="btn btn-outline" onClick={() => append({ routeFrom: 'BHIWANDI', routeTo: '', loadWeight: '', rate: 0, unit: 'PER KGS', remarks: '' })}>
                  <Plus size={16} /> Add Row
                </button>
              </div>

              <div className="section-card">
                <h3 className="section-title">Terms & Conditions</h3>
                <div className="form-group">
                  <textarea className="form-input" rows="6" {...register('termsAndConditions')} />
                </div>
              </div>
              
            </form>
          </div>
        </div>

        {/* Right Pane - Live Preview */}
        <div className="pane-right">
          <PDFTemplate data={watchAllFields} />
        </div>

      </div>
    </div>
  );
}
