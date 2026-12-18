const mongoose = require('mongoose');
const { Employee, EmployeeBrokerUpdateLog, EmployeeBrokerUpdateQuota } = require('../models');

const MAX_UPDATES_PER_BROKER = 3;

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Applies one selected-Employee Broker mutation together with its quota and
 * audit log in a MongoDB transaction. The unique per-employee/Broker quota
 * document is atomically incremented inside that transaction. Concurrent
 * writes serialize on that document, and a failed mutation rolls the quota and
 * audit entry back. The business database therefore needs MongoDB transaction
 * support (Atlas/replica set), which the production deployment provides.
 */
async function runEmployeeBrokerUpdate({ employeeId, brokerId, brokerNameSnapshot = '', action, mutate }) {
  if (!employeeId) return { result: await mutate(null), updatesRemaining: null };
  const employeeKey = new mongoose.Types.ObjectId(String(employeeId));
  const brokerKey = new mongoose.Types.ObjectId(String(brokerId));

  // Ensure the pair's lock/counter exists before entering the transaction.
  // Backfill from immutable audit rows if the counter ever needs reconstruction.
  const existingQuota = await EmployeeBrokerUpdateQuota.findOne({ employee: employeeKey, broker: brokerKey }).lean();
  if (!existingQuota) {
    const used = Math.min(MAX_UPDATES_PER_BROKER, await EmployeeBrokerUpdateLog.countDocuments({ employee: employeeKey, broker: brokerKey }));
    try {
      await EmployeeBrokerUpdateQuota.updateOne(
        { employee: employeeKey, broker: brokerKey },
        { $setOnInsert: { employee: employeeKey, broker: brokerKey, used } },
        { upsert: true }
      );
    } catch (error) {
      // A concurrent request may create the same unique pair first.
      if (error?.code !== 11000) throw error;
    }
  }

  const session = await mongoose.startSession();
  let updatesRemaining = 0;
  let result;
  try {
    await session.withTransaction(async () => {
      const employee = await Employee.findById(employeeKey).session(session).select('status canManageBrokers name');
      if (!employee || employee.status !== 'active' || employee.canManageBrokers !== true) {
        throw httpError(403, 'Broker Management permission is required.');
      }

      const quota = await EmployeeBrokerUpdateQuota.findOneAndUpdate(
        { employee: employeeKey, broker: brokerKey, used: { $lt: MAX_UPDATES_PER_BROKER } },
        { $inc: { used: 1 } },
        { returnDocument: 'after', session }
      );
      if (!quota) {
        throw httpError(403, 'You have reached the maximum of 3 updates allowed for this broker.');
      }

      result = await mutate(session);
      await EmployeeBrokerUpdateLog.create([{
        employee: employeeKey,
        employeeNameSnapshot: employee.name || '',
        broker: brokerKey,
        brokerNameSnapshot: brokerNameSnapshot || '',
        action,
        timestamp: new Date(),
      }], { session });
      updatesRemaining = MAX_UPDATES_PER_BROKER - quota.used;
    });
    return { result, updatesRemaining };
  } finally {
    await session.endSession();
  }
}

async function getEmployeeBrokerUpdatesRemaining(employeeId, brokerId) {
  const quota = await EmployeeBrokerUpdateQuota.findOne({ employee: employeeId, broker: brokerId }).lean();
  const used = quota?.used ?? await EmployeeBrokerUpdateLog.countDocuments({ employee: employeeId, broker: brokerId });
  return MAX_UPDATES_PER_BROKER - Math.min(MAX_UPDATES_PER_BROKER, used || 0);
}

module.exports = {
  MAX_UPDATES_PER_BROKER,
  runEmployeeBrokerUpdate,
  getEmployeeBrokerUpdatesRemaining,
};
