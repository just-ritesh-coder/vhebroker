'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Secure IPC bridge exposed to the React renderer via window.electronAPI
 * contextIsolation: true ensures renderer code cannot access Node.js APIs directly.
 */
contextBridge.exposeInMainWorld('electronAPI', {
  // ── Dashboard ──────────────────────────────────────────────────────────────
  getDashboardStats: () => ipcRenderer.invoke('dashboard:getStats'),

  // ── Brokers ───────────────────────────────────────────────────────────────
  getAllBrokers: () => ipcRenderer.invoke('broker:getAll'),
  getBrokerById: (id) => ipcRenderer.invoke('broker:getById', id),
  createBroker: (data) => ipcRenderer.invoke('broker:create', data),
  updateBroker: (data) => ipcRenderer.invoke('broker:update', data),
  deleteBroker: (id) => ipcRenderer.invoke('broker:delete', id),
  toggleBrokerStatus: (id) => ipcRenderer.invoke('broker:toggleStatus', id),

  // ── Vehicles ──────────────────────────────────────────────────────────────
  getAllVehicles: () => ipcRenderer.invoke('vehicle:getAll'),
  getVehicleById: (id) => ipcRenderer.invoke('vehicle:getById', id),
  getVehiclesByBroker: (brokerId) => ipcRenderer.invoke('vehicle:getByBroker', brokerId),
  createVehicle: (data) => ipcRenderer.invoke('vehicle:create', data),
  updateVehicle: (data) => ipcRenderer.invoke('vehicle:update', data),
  deleteVehicle: (id) => ipcRenderer.invoke('vehicle:delete', id),
  searchVehicles: (filters) => ipcRenderer.invoke('vehicle:search', filters),

  // ── Enquiries ─────────────────────────────────────────────────────────────
  getAllEnquiries: () => ipcRenderer.invoke('enquiry:getAll'),
  getEnquiryById: (id) => ipcRenderer.invoke('enquiry:getById', id),
  createEnquiry: (data) => ipcRenderer.invoke('enquiry:create', data),
  updateEnquiry: (data) => ipcRenderer.invoke('enquiry:update', data),
  updateEnquiryStatus: (id, status) => ipcRenderer.invoke('enquiry:updateStatus', { id, status }),
  deleteEnquiry: (id) => ipcRenderer.invoke('enquiry:delete', id),
});
