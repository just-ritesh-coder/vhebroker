import React from 'react';

const PDFTemplate = ({ data }) => {
  // Add some fallback values for initial render
  const safeData = data || {
    quotationNo: '...',
    date: new Date(),
    customer: {},
    shipment: {},
    rates: [],
    termsAndConditions: ''
  };

  const formatDate = (date) => {
    if (!date) return '';
    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
  };

  return (
    <div className="a4-preview" id="pdf-content">
      <div className="pdf-header">
        <div className="pdf-company-name">VEER <span>HANUMAN</span> EXPRESS</div>
        <div className="pdf-subtitle">Transport Contractor & Commission Agent</div>
        <div className="pdf-address">
          Address:- Asthavinayak Residency, Wing, C-2 Office No,103,<br/>
          Purna Village Bhiwandi Dist-Thane:-421302<br/>
          Mob:- 9057950497, 8421514702, 9028224702
        </div>
      </div>

      <hr style={{ border: '1px solid #000', margin: '15px 0' }} />

      <div style={{ fontSize: '12px', marginBottom: '20px' }}>
        <strong>Date:</strong> {formatDate(safeData.date)}<br/>
        <strong>Quote Ref No.:</strong> [{safeData.quotationNo}]<br/><br/>
        
        <strong>Service Provider Details</strong><br/>
        Name: Veer Hanuman Express<br/>
        Contact Person: LALIT MANTRI<br/>
        Email: VEERHANUMANEXPRESS@GMAIL.COM<br/><br/>

        <strong>Customer Information</strong><br/>
        Client Name:- {safeData.customer?.name?.toUpperCase() || '__________________'}<br/>
        ADD:- {safeData.customer?.address?.toUpperCase() || '__________________'}<br/>
      </div>

      <strong style={{ fontSize: '14px' }}>Schedule of Charges</strong>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '10px', fontSize: '12px' }}>
        <thead>
          <tr>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}>Sr. No.</th>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}>Route Details</th>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}>Route Details</th>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}>Load/Weight</th>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}>Rate (₹)</th>
            <th style={{ border: '1px solid #000', padding: '5px', textAlign: 'left' }}></th>
          </tr>
        </thead>
        <tbody>
          {safeData.rates && safeData.rates.length > 0 ? (
            safeData.rates.map((rate, index) => (
              <tr key={index}>
                <td style={{ border: '1px solid #000', padding: '5px' }}>{index + 1}</td>
                <td style={{ border: '1px solid #000', padding: '5px', textTransform: 'uppercase' }}>{rate.routeFrom}</td>
                <td style={{ border: '1px solid #000', padding: '5px', textTransform: 'uppercase' }}>{rate.routeTo}</td>
                <td style={{ border: '1px solid #000', padding: '5px', backgroundColor: rate.loadWeight ? '#ffff99' : 'transparent', textTransform: 'uppercase' }}>{rate.loadWeight}</td>
                <td style={{ border: '1px solid #000', padding: '5px', color: 'red', textTransform: 'uppercase' }}>{rate.rate} {rate.unit}</td>
                <td style={{ border: '1px solid #000', padding: '5px', backgroundColor: rate.remarks ? '#ffff99' : 'transparent', textTransform: 'uppercase' }}>{rate.remarks}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td style={{ border: '1px solid #000', padding: '5px' }}>1</td>
              <td style={{ border: '1px solid #000', padding: '5px' }}>-</td>
              <td style={{ border: '1px solid #000', padding: '5px' }}>-</td>
              <td style={{ border: '1px solid #000', padding: '5px' }}>-</td>
              <td style={{ border: '1px solid #000', padding: '5px' }}>-</td>
              <td style={{ border: '1px solid #000', padding: '5px' }}>-</td>
            </tr>
          )}
        </tbody>
      </table>

      <div style={{ marginTop: '40px', fontSize: '12px', pageBreakBefore: 'auto' }}>
        <strong>Terms and Conditions</strong>
        <ol style={{ paddingLeft: '20px', marginTop: '10px' }}>
          {safeData.termsAndConditions.split('\n').map((term, i) => (
            term.trim() && <li key={i}>{term}</li>
          ))}
        </ol>
        <p style={{ marginTop: '20px' }}>
          We appreciate the opportunity to serve your transport needs at <strong>Veer Hanuman Express.</strong>
        </p>
        <br/><br/>
        <strong>Authorized Signatory</strong><br/>
        {safeData.authorizedSignatory || 'For Veer Hanuman Express'}<br/>
        Phone: 9057950497 / 9028224702
      </div>
    </div>
  );
};

export default PDFTemplate;
