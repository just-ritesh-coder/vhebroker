const mongoose = require('mongoose');
const { MAX_LOAD_POINTS, MAX_LOAD_POINT_LENGTH } = require('../utils/loadPoints');
const { MAX_EWAY_BILLS } = require('../utils/ewayBills');
const { MAX_LOAD_PARTIES } = require('../utils/loadParties');

const EwayBillSchema = new mongoose.Schema({
  number: { type: String, required: true, trim: true },
  expiryDate: { type: Date, required: true },
}, { _id: false });

const PartySnapshotSchema = new mongoose.Schema({
  party: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', default: null },
  name: { type: String, trim: true, default: '' },
  contactNumber: { type: String, trim: true, default: '' },
}, { _id: false });

const BrokerSnapshotSchema = new mongoose.Schema({
  broker: { type: mongoose.Schema.Types.ObjectId, ref: 'Broker', default: null },
  name: { type: String, trim: true, default: '' },
  companyName: { type: String, trim: true, default: '' },
  mobile: { type: String, trim: true, default: '' },
}, { _id: false });

const LoadHistorySchema = new mongoose.Schema({
  event: { type: String, required: true, trim: true },
  previousStatus: { type: String, default: null },
  newStatus: { type: String, default: null },
  at: { type: Date, default: Date.now },
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  accountType: { type: String, enum: ['admin', 'employee'], required: true },
  displayName: { type: String, trim: true, default: '' },
  previousValue: { type: Date, default: undefined },
  newValue: { type: Date, default: undefined },
  podId: { type: String, default: undefined },
  podFilename: { type: String, default: undefined },
}, { _id: true });

const LoadRemarkSchema = new mongoose.Schema({
  requestId: { type: String, trim: true, maxlength: 100, default: '' },
  text: { type: String, required: true, trim: true, maxlength: 1500 },
  createdAt: { type: Date, required: true, default: Date.now },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  displayName: { type: String, trim: true, default: '' },
  accountType: { type: String, enum: ['admin', 'employee'], required: true },
}, { _id: true });

const PodDocumentSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true },
  objectKey: { type: String, required: true, select: false },
  deletingToken: { type: String, select: false, default: undefined },
  originalFilename: { type: String, required: true, trim: true, maxlength: 180 },
  contentType: { type: String, required: true, enum: ['application/pdf', 'image/jpeg', 'image/png'] },
  size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  uploadedAt: { type: Date, required: true, default: Date.now },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  accountType: { type: String, enum: ['admin', 'employee'], required: true },
  displayName: { type: String, trim: true, default: '' },
}, { _id: false });

const LoadSchema = new mongoose.Schema({
  lrNumber: { type: String, required: true, trim: true },
  memoNumber: { type: String, trim: true, default: '' },
  loadDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  from: { type: String, required: true, trim: true },
  to: { type: String, required: true, trim: true },
  packageQuantity: { type: Number, min: 0, default: null },
  weight: { type: Number, min: 0, default: null },
  weightUnit: { type: String, enum: ['KG', 'MT'], default: 'KG' },
  consignor: { type: PartySnapshotSchema, default: () => ({}) },
  consignee: { type: PartySnapshotSchema, default: () => ({}) },
  consignors: { type: [PartySnapshotSchema], default: [], validate: (parties) => parties.length <= MAX_LOAD_PARTIES },
  consignees: { type: [PartySnapshotSchema], default: [], validate: (parties) => parties.length <= MAX_LOAD_PARTIES },
  loadingPoint: { type: String, trim: true, default: '' },
  unloadingPoint: { type: String, trim: true, default: '' },
  loadingPoints: { type: [{ type: String, trim: true, maxlength: MAX_LOAD_POINT_LENGTH }], default: [], validate: (points) => points.length <= MAX_LOAD_POINTS },
  unloadingPoints: { type: [{ type: String, trim: true, maxlength: MAX_LOAD_POINT_LENGTH }], default: [], validate: (points) => points.length <= MAX_LOAD_POINTS },
  vehicleNumber: { type: String, trim: true, default: '' },
  driverMobile: { type: String, trim: true, default: '' },
  broker: { type: mongoose.Schema.Types.ObjectId, ref: 'Broker', default: null, index: true },
  brokerSnapshot: { type: BrokerSnapshotSchema, default: () => ({}) },
  ewayBillNumber: { type: String, trim: true, default: '' },
  ewayBillExpiresAt: { type: Date, default: null },
  ewayBills: { type: [EwayBillSchema], default: [], validate: (bills) => bills.length <= MAX_EWAY_BILLS },
  loadedAt: { type: Date, default: null },
  unloadedAt: { type: Date, default: null },
  status: { type: String, enum: ['pending_loading', 'loaded', 'in_transit', 'completed'], default: 'pending_loading', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  createdByAccountType: { type: String, enum: ['admin', 'employee'], required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
  updatedByAccountType: { type: String, enum: ['admin', 'employee'], required: true },
  history: { type: [LoadHistorySchema], default: [] },
  remarks: { type: [LoadRemarkSchema], default: [] },
  podDocuments: { type: [PodDocumentSchema], default: [] },
}, { timestamps: true });

LoadSchema.index({ lrNumber: 1 });
LoadSchema.index({ from: 1, to: 1 });
LoadSchema.index({ vehicleNumber: 1 });
LoadSchema.index({ 'brokerSnapshot.broker': 1 });
LoadSchema.index({ 'consignor.party': 1, 'consignee.party': 1 });
LoadSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Load', LoadSchema);
