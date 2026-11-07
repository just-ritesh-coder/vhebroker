'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// ─── Database Setup ──────────────────────────────────────────────────────────
let db;
let SQL;
let dbFilePath;

async function initDatabase() {
  try {
    // sql.js: pure WebAssembly SQLite — no native compilation required
    const initSqlJs = require('sql.js');
    // locateFile ensures the WASM binary is found both in dev and in the
    // asar-unpacked production bundle (asarUnpack in electron-builder config)
    SQL = await initSqlJs({
      locateFile: (file) => {
        if (app.isPackaged) {
          return path.join(
            process.resourcesPath,
            'app.asar.unpacked',
            'node_modules',
            'sql.js',
            'dist',
            file
          );
        }
        return path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', file);
      },
    });

    const userDataPath = app.getPath('userData');
    dbFilePath = path.join(userDataPath, 'tbms.db');
    console.log('[TBMS] Database path:', dbFilePath);

    // Load existing DB from disk, or create fresh
    if (fs.existsSync(dbFilePath)) {
      const fileBuffer = fs.readFileSync(dbFilePath);
      db = new SQL.Database(fileBuffer);
      console.log('[TBMS] Loaded existing database.');
    } else {
      db = new SQL.Database();
      console.log('[TBMS] Created new database.');
    }

    db.run('PRAGMA foreign_keys = ON;');
    createTables();
    seedDemoDataIfEmpty();
    saveDatabase();

    console.log('[TBMS] Database initialized successfully.');
  } catch (err) {
    console.error('[TBMS] Database initialization error:', err);
  }
}

function saveDatabase() {
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbFilePath, buffer);
  } catch (err) {
    console.error('[TBMS] Error saving database:', err);
  }
}

// Helper: run a query and return all rows as objects
function queryAll(sql, params = []) {
  try {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  } catch (err) {
    console.error('[TBMS] queryAll error:', sql, err);
    return [];
  }
}

// Helper: run a query and return first row
function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows[0] || null;
}

// Helper: run INSERT/UPDATE/DELETE, returns lastInsertRowid
function run(sql, params = []) {
  db.run(sql, params);
  const result = queryOne('SELECT last_insert_rowid() as id');
  return result ? result.id : null;
}

function createTables() {
  db.run(`
    CREATE TABLE IF NOT EXISTS brokers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      contact_person TEXT NOT NULL,
      mobile TEXT NOT NULL,
      alt_mobile TEXT,
      address TEXT,
      city TEXT,
      state TEXT,
      gst_number TEXT,
      notes TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      broker_id INTEGER NOT NULL,
      from_location TEXT NOT NULL,
      to_location TEXT NOT NULL,
      weight_capacity REAL NOT NULL,
      vehicle_type TEXT NOT NULL,
      quantity INTEGER DEFAULT 1,
      freight_rate REAL,
      available_date TEXT NOT NULL,
      notes TEXT,
      status TEXT DEFAULT 'available',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      broker_id INTEGER NOT NULL,
      vehicle_id INTEGER,
      customer_name TEXT,
      customer_mobile TEXT,
      from_location TEXT NOT NULL,
      to_location TEXT NOT NULL,
      vehicle_type TEXT,
      required_weight REAL,
      required_date TEXT,
      customer_rate REAL,
      broker_rate REAL,
      status TEXT DEFAULT 'Pending',
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (broker_id) REFERENCES brokers(id)
    )
  `);
}

function seedDemoDataIfEmpty() {
  const result = queryOne('SELECT COUNT(*) as count FROM brokers');
  if (result && result.count > 0) return;

  console.log('[TBMS] Seeding demo data...');

  const brokers = [
    ['Shree Ram Transport Co.', 'Ramesh Sharma', '9876543210', '9812345678', '12, Industrial Area, Phase 1', 'Delhi', 'Delhi', '07AABCS1429B1ZB', 'Reliable partner since 2018', 'active'],
    ['Bharat Logistics Pvt Ltd', 'Suresh Patel', '9823456789', '9800123456', 'Plot 45, GIDC Estate', 'Ahmedabad', 'Gujarat', '24AABCB1234C1ZA', 'Specializes in container movement', 'active'],
    ['Om Sai Carriers', 'Mahesh Yadav', '9712345678', null, 'Near Bus Stand, NH-8', 'Jaipur', 'Rajasthan', null, 'Good rates for western routes', 'active'],
    ['Krishna Transport Services', 'Vijay Kumar', '9634567890', '9611223344', 'Sector 22, Transport Nagar', 'Ludhiana', 'Punjab', '03AABCK5678D1ZC', 'Punjab and HP routes expert', 'active'],
    ['Ganesh Road Lines', 'Anil Gupta', '9556789012', null, 'Old Agra Road, Bypass', 'Agra', 'Uttar Pradesh', null, 'Covers entire UP region', 'active'],
    ['Mahalaxmi Freight Carriers', 'Deepak Joshi', '9478901234', '9455123456', 'MG Road, Near Toll', 'Nagpur', 'Maharashtra', '27AABCM9012E1ZD', 'Central India specialist', 'active'],
    ['Sai Speed Logistics', 'Pradeep Singh', '9390123456', null, 'Ring Road, Transport Hub', 'Indore', 'Madhya Pradesh', null, 'Quick turnaround', 'active'],
    ['Balaji Transport Corp', 'Ravi Reddy', '9212345678', '9200987654', 'Uppal, Hyderabad Road', 'Hyderabad', 'Telangana', '36AABCB2345F1ZE', 'South India network', 'active'],
    ['Durga Roadways', 'Santosh Mishra', '9134567890', null, 'Bidhan Nagar, Sector 5', 'Kolkata', 'West Bengal', null, 'East India operations', 'inactive'],
    ['Venkateswara Transports', 'Anand Rao', '9056789012', '9033445566', 'Anna Salai, Guindy', 'Chennai', 'Tamil Nadu', '33AABCV6789G1ZF', 'South and south-west specialist', 'active'],
  ];

  const brokerIds = [];
  for (const b of brokers) {
    const id = run(
      `INSERT INTO brokers (company_name,contact_person,mobile,alt_mobile,address,city,state,gst_number,notes,status)
       VALUES (?,?,?,?,?,?,?,?,?,?)`, b
    );
    brokerIds.push(id);
  }

  const d = (offset) => {
    const dt = new Date();
    dt.setDate(dt.getDate() + offset);
    return dt.toISOString().split('T')[0];
  };

  const vehicles = [
    [brokerIds[0], 'Delhi', 'Mumbai', 25, 'Container', 2, 45000, d(1), 'AC Cabin, GPS Enabled', 'available'],
    [brokerIds[0], 'Delhi', 'Jaipur', 10, 'Open Body', 3, 12000, d(0), 'Regular route', 'available'],
    [brokerIds[1], 'Ahmedabad', 'Mumbai', 20, 'Container', 1, 28000, d(2), 'Night loading available', 'available'],
    [brokerIds[1], 'Ahmedabad', 'Delhi', 30, 'Trailer', 1, 55000, d(3), 'Heavy goods capable', 'available'],
    [brokerIds[2], 'Jaipur', 'Delhi', 15, 'Open Body', 4, 15000, d(1), null, 'available'],
    [brokerIds[2], 'Jaipur', 'Ahmedabad', 10, 'Container', 2, 18000, d(0), 'Load from city depot', 'available'],
    [brokerIds[3], 'Ludhiana', 'Delhi', 20, 'Container', 3, 22000, d(2), null, 'available'],
    [brokerIds[3], 'Delhi', 'Ludhiana', 15, 'Open Body', 2, 14000, d(1), 'Return load preferred', 'available'],
    [brokerIds[4], 'Agra', 'Mumbai', 25, 'Trailer', 1, 48000, d(4), 'Marble and stone specialist', 'available'],
    [brokerIds[4], 'Agra', 'Delhi', 10, 'Open Body', 5, 8000, d(0), null, 'available'],
    [brokerIds[5], 'Nagpur', 'Mumbai', 20, 'Container', 2, 32000, d(2), 'Central depot loading', 'available'],
    [brokerIds[5], 'Nagpur', 'Hyderabad', 15, 'Open Body', 3, 20000, d(1), null, 'available'],
    [brokerIds[6], 'Indore', 'Delhi', 25, 'Trailer', 1, 52000, d(3), 'Super link available', 'available'],
    [brokerIds[6], 'Indore', 'Ahmedabad', 10, 'Container', 2, 16000, d(0), null, 'available'],
    [brokerIds[7], 'Hyderabad', 'Chennai', 15, 'Container', 2, 24000, d(2), 'FMCG specialist', 'available'],
    [brokerIds[7], 'Hyderabad', 'Mumbai', 30, 'Trailer', 1, 58000, d(5), 'Mega carrier available', 'available'],
    [brokerIds[8], 'Kolkata', 'Delhi', 20, 'Container', 1, 42000, d(3), null, 'available'],
    [brokerIds[8], 'Kolkata', 'Patna', 10, 'Open Body', 4, 9000, d(1), null, 'available'],
    [brokerIds[9], 'Chennai', 'Hyderabad', 15, 'Open Body', 3, 18000, d(2), 'Coastal route', 'available'],
    [brokerIds[9], 'Chennai', 'Bangalore', 10, 'Container', 2, 14000, d(1), 'Tech park deliveries', 'available'],
  ];

  for (const v of vehicles) {
    run(`INSERT INTO vehicles (broker_id,from_location,to_location,weight_capacity,vehicle_type,quantity,freight_rate,available_date,notes,status)
         VALUES (?,?,?,?,?,?,?,?,?,?)`, v);
  }

  const enquiries = [
    [brokerIds[0], 1, 'Ravi Industries', '9988776655', 'Delhi', 'Mumbai', 'Container', 20, d(1), 42000, 45000, 'Rate Shared', 'Awaiting customer confirmation'],
    [brokerIds[1], 3, 'Mehta Textiles', '9977665544', 'Ahmedabad', 'Mumbai', 'Container', 15, d(2), 25000, 28000, 'Confirmed', 'Loading scheduled for morning'],
    [brokerIds[2], 5, 'Jain Marble Co', '9966554433', 'Jaipur', 'Delhi', 'Open Body', 10, d(1), 13000, 15000, 'Pending', null],
    [brokerIds[3], 7, 'Punjab Agro Ltd', '9955443322', 'Ludhiana', 'Delhi', 'Container', 18, d(2), 20000, 22000, 'Interested', 'Broker confirmed vehicle availability'],
    [brokerIds[4], 9, 'Stone Palace', '9944332211', 'Agra', 'Mumbai', 'Trailer', 22, d(4), 45000, 48000, 'Sent', 'Enquiry sent to broker'],
    [brokerIds[5], 11, 'Central Goods Co', '9933221100', 'Nagpur', 'Mumbai', 'Container', 18, d(2), 30000, 32000, 'Rate Shared', null],
    [brokerIds[6], 13, 'MP Exports', '9922110099', 'Indore', 'Delhi', 'Trailer', 20, d(3), 48000, 52000, 'Confirmed', 'Payment advance received'],
    [brokerIds[7], 15, 'Hyderabad FMCG', '9911009988', 'Hyderabad', 'Chennai', 'Container', 12, d(2), 22000, 24000, 'Pending', null],
    [brokerIds[8], 17, 'East India Corp', '9900998877', 'Kolkata', 'Delhi', 'Container', 18, d(3), 40000, 42000, 'Rejected', 'Rate too high for customer'],
    [brokerIds[9], 19, 'South Logistics', '9889887766', 'Chennai', 'Hyderabad', 'Open Body', 12, d(2), 16000, 18000, 'Interested', null],
  ];

  for (const e of enquiries) {
    run(`INSERT INTO enquiries (broker_id,vehicle_id,customer_name,customer_mobile,from_location,to_location,vehicle_type,required_weight,required_date,customer_rate,broker_rate,status,notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, e);
  }

  console.log('[TBMS] Demo data seeded successfully.');
}

// ─── IPC Handlers: Brokers ────────────────────────────────────────────────────
function registerBrokerHandlers() {
  ipcMain.handle('broker:getAll', () => {
    return queryAll('SELECT * FROM brokers ORDER BY created_at DESC');
  });

  ipcMain.handle('broker:getById', (_, id) => {
    return queryOne('SELECT * FROM brokers WHERE id = ?', [id]);
  });

  ipcMain.handle('broker:create', (_, d) => {
    const id = run(
      `INSERT INTO brokers (company_name,contact_person,mobile,alt_mobile,address,city,state,gst_number,notes,status)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [d.company_name, d.contact_person, d.mobile, d.alt_mobile || null,
       d.address || null, d.city || null, d.state || null,
       d.gst_number || null, d.notes || null, d.status || 'active']
    );
    saveDatabase();
    return queryOne('SELECT * FROM brokers WHERE id = ?', [id]);
  });

  ipcMain.handle('broker:update', (_, d) => {
    db.run(
      `UPDATE brokers SET company_name=?,contact_person=?,mobile=?,alt_mobile=?,address=?,city=?,state=?,gst_number=?,notes=?,status=?,updated_at=datetime('now') WHERE id=?`,
      [d.company_name, d.contact_person, d.mobile, d.alt_mobile || null,
       d.address || null, d.city || null, d.state || null,
       d.gst_number || null, d.notes || null, d.status, d.id]
    );
    saveDatabase();
    return queryOne('SELECT * FROM brokers WHERE id = ?', [d.id]);
  });

  ipcMain.handle('broker:delete', (_, id) => {
    db.run('DELETE FROM brokers WHERE id = ?', [id]);
    saveDatabase();
    return { success: true };
  });

  ipcMain.handle('broker:toggleStatus', (_, id) => {
    const broker = queryOne('SELECT status FROM brokers WHERE id = ?', [id]);
    const newStatus = broker.status === 'active' ? 'inactive' : 'active';
    db.run("UPDATE brokers SET status=?,updated_at=datetime('now') WHERE id=?", [newStatus, id]);
    saveDatabase();
    return queryOne('SELECT * FROM brokers WHERE id = ?', [id]);
  });
}

// ─── IPC Handlers: Vehicles ───────────────────────────────────────────────────
function registerVehicleHandlers() {
  const vehicleJoin = `
    SELECT v.*, b.company_name, b.contact_person, b.mobile as broker_mobile
    FROM vehicles v JOIN brokers b ON v.broker_id = b.id
  `;

  ipcMain.handle('vehicle:getAll', () =>
    queryAll(vehicleJoin + ' ORDER BY v.created_at DESC')
  );

  ipcMain.handle('vehicle:getById', (_, id) =>
    queryOne(vehicleJoin + ' WHERE v.id = ?', [id])
  );

  ipcMain.handle('vehicle:getByBroker', (_, brokerId) =>
    queryAll(vehicleJoin + ' WHERE v.broker_id = ? ORDER BY v.created_at DESC', [brokerId])
  );

  ipcMain.handle('vehicle:create', (_, d) => {
    const id = run(
      `INSERT INTO vehicles (broker_id,from_location,to_location,weight_capacity,vehicle_type,quantity,freight_rate,available_date,notes,status)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [d.broker_id, d.from_location, d.to_location, d.weight_capacity,
       d.vehicle_type, d.quantity || 1, d.freight_rate || null,
       d.available_date, d.notes || null, d.status || 'available']
    );
    saveDatabase();
    return queryOne(vehicleJoin + ' WHERE v.id = ?', [id]);
  });

  ipcMain.handle('vehicle:update', (_, d) => {
    db.run(
      `UPDATE vehicles SET broker_id=?,from_location=?,to_location=?,weight_capacity=?,vehicle_type=?,quantity=?,freight_rate=?,available_date=?,notes=?,status=?,updated_at=datetime('now') WHERE id=?`,
      [d.broker_id, d.from_location, d.to_location, d.weight_capacity,
       d.vehicle_type, d.quantity, d.freight_rate || null,
       d.available_date, d.notes || null, d.status, d.id]
    );
    saveDatabase();
    return queryOne(vehicleJoin + ' WHERE v.id = ?', [d.id]);
  });

  ipcMain.handle('vehicle:delete', (_, id) => {
    db.run('DELETE FROM vehicles WHERE id = ?', [id]);
    saveDatabase();
    return { success: true };
  });

  ipcMain.handle('vehicle:search', (_, { from_location, to_location, weight, vehicle_type, required_date }) => {
    let sql = vehicleJoin + ` WHERE v.status='available' AND b.status='active'`;
    const params = [];

    if (from_location) { sql += ` AND LOWER(v.from_location) LIKE LOWER(?)`; params.push(`%${from_location}%`); }
    if (to_location)   { sql += ` AND LOWER(v.to_location) LIKE LOWER(?)`;   params.push(`%${to_location}%`); }
    if (weight)        { sql += ` AND v.weight_capacity >= ?`;                 params.push(parseFloat(weight)); }
    if (vehicle_type && vehicle_type !== 'All') { sql += ` AND v.vehicle_type = ?`; params.push(vehicle_type); }
    if (required_date) { sql += ` AND v.available_date <= ?`;                  params.push(required_date); }

    sql += ' ORDER BY v.available_date ASC';
    return queryAll(sql, params);
  });
}

// ─── IPC Handlers: Enquiries ──────────────────────────────────────────────────
function registerEnquiryHandlers() {
  const enquiryJoin = `
    SELECT e.*, b.company_name, b.contact_person, b.mobile as broker_mobile
    FROM enquiries e JOIN brokers b ON e.broker_id = b.id
  `;

  ipcMain.handle('enquiry:getAll', () =>
    queryAll(enquiryJoin + ' ORDER BY e.created_at DESC')
  );

  ipcMain.handle('enquiry:getById', (_, id) =>
    queryOne(enquiryJoin + ' WHERE e.id = ?', [id])
  );

  ipcMain.handle('enquiry:create', (_, d) => {
    const id = run(
      `INSERT INTO enquiries (broker_id,vehicle_id,customer_name,customer_mobile,from_location,to_location,vehicle_type,required_weight,required_date,customer_rate,broker_rate,status,notes)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [d.broker_id, d.vehicle_id || null, d.customer_name || null, d.customer_mobile || null,
       d.from_location, d.to_location, d.vehicle_type || null, d.required_weight || null,
       d.required_date || null, d.customer_rate || null, d.broker_rate || null,
       d.status || 'Pending', d.notes || null]
    );
    saveDatabase();
    return queryOne(enquiryJoin + ' WHERE e.id = ?', [id]);
  });

  ipcMain.handle('enquiry:update', (_, d) => {
    db.run(
      `UPDATE enquiries SET broker_id=?,customer_name=?,customer_mobile=?,from_location=?,to_location=?,vehicle_type=?,required_weight=?,required_date=?,customer_rate=?,broker_rate=?,status=?,notes=?,updated_at=datetime('now') WHERE id=?`,
      [d.broker_id, d.customer_name || null, d.customer_mobile || null,
       d.from_location, d.to_location, d.vehicle_type || null,
       d.required_weight || null, d.required_date || null,
       d.customer_rate || null, d.broker_rate || null,
       d.status, d.notes || null, d.id]
    );
    saveDatabase();
    return queryOne(enquiryJoin + ' WHERE e.id = ?', [d.id]);
  });

  ipcMain.handle('enquiry:updateStatus', (_, { id, status }) => {
    db.run("UPDATE enquiries SET status=?,updated_at=datetime('now') WHERE id=?", [status, id]);
    saveDatabase();
    return queryOne(enquiryJoin + ' WHERE e.id = ?', [id]);
  });

  ipcMain.handle('enquiry:delete', (_, id) => {
    db.run('DELETE FROM enquiries WHERE id = ?', [id]);
    saveDatabase();
    return { success: true };
  });
}

// ─── IPC Handlers: Dashboard ──────────────────────────────────────────────────
function registerDashboardHandlers() {
  ipcMain.handle('dashboard:getStats', () => {
    const totalBrokers      = queryOne('SELECT COUNT(*) as count FROM brokers').count;
    const activeBrokers     = queryOne("SELECT COUNT(*) as count FROM brokers WHERE status='active'").count;
    const totalVehicles     = queryOne("SELECT COUNT(*) as count FROM vehicles WHERE status='available'").count;
    const pendingEnquiries  = queryOne("SELECT COUNT(*) as count FROM enquiries WHERE status='Pending'").count;
    const confirmedEnquiries = queryOne("SELECT COUNT(*) as count FROM enquiries WHERE status='Confirmed'").count;

    const recentBrokers   = queryAll('SELECT * FROM brokers ORDER BY created_at DESC LIMIT 5');
    const recentVehicles  = queryAll(`SELECT v.*,b.company_name FROM vehicles v JOIN brokers b ON v.broker_id=b.id ORDER BY v.created_at DESC LIMIT 5`);
    const recentEnquiries = queryAll(`SELECT e.*,b.company_name FROM enquiries e JOIN brokers b ON e.broker_id=b.id ORDER BY e.created_at DESC LIMIT 5`);

    return { totalBrokers, activeBrokers, totalVehicles, pendingEnquiries, confirmedEnquiries, recentBrokers, recentVehicles, recentEnquiries };
  });
}

// ─── Window Creation ──────────────────────────────────────────────────────────
function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Transport Broker Management System',
    backgroundColor: '#f8fafc',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setMenuBarVisibility(false);

  if (!app.isPackaged && process.env.NODE_ENV === 'development') {
    // Dev mode: load Vite dev server and open DevTools
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    // Production / packaged: load built assets, no DevTools
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.once('ready-to-show', () => {
    win.show();
    win.maximize();
  });

  return win;
}

// ─── App Lifecycle ────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  await initDatabase();
  registerBrokerHandlers();
  registerVehicleHandlers();
  registerEnquiryHandlers();
  registerDashboardHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
