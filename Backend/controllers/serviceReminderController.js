const ServiceReminder = require("../models/reminderModel");
const Vehicle = require("../models/vehicleModel");
const Owner = require("../models/ownerModel");
const mongoose = require('mongoose');
const { exec } = require('child_process');
const path = require('path');
const nodemailer = require('nodemailer');
const client = require('../whatsappClient');

const sendWhatsAppNotification = async (phoneNumber, vehicle, reminder) => {
  try {
    // Validate required parameters
    if (!phoneNumber || !vehicle || !reminder) {
      throw new Error('Missing required parameters');
    }

    // Format phone number (with better validation)
    const formattedNumber = formatPhoneNumber(phoneNumber);
    if (!formattedNumber) {
      throw new Error('Invalid phone number format');
    }

    // Safe date formatting
    const formatDate = (date) => {
      if (!date) return 'Not specified';
      try {
        const dateObj = date instanceof Date ? date : new Date(date);
        return dateObj.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        });
      } catch (e) {
        console.error('Date formatting error:', e);
        return 'Invalid date';
      }
    };

    // Format mileage display
    const formatMileage = (mileage) => {
      return mileage ? `${mileage.toLocaleString()} km` : 'Not specified';
    };

    // Service type descriptions
    const serviceDescriptions = {
      'Oil Change': 'Regular engine oil and filter replacement',
      'Tire Rotation': 'Rotating tires to ensure even wear',
      'Brake Inspection': 'Checking brake pads, rotors, and fluid',
      'Engine Tune-up': 'Spark plugs, filters, and system checks',
      'Transmission Service': 'Fluid change and system inspection',
      'Battery Check': 'Testing and cleaning battery connections',
      'Coolant Flush': 'Replacing engine coolant',
      'Air Filter Replacement': 'Replacing engine air filter',
      'Wheel Alignment': 'Adjusting wheel angles to specification',
      'Other': 'Custom service not listed'
    };

    // Create message with beautiful formatting
    const message = `
🚗 *AUTODRIVE SERVICE REMINDER* 🚗

Dear Valued Customer,

This is a friendly reminder about your upcoming vehicle service with *AutoDrive*.

*SERVICE DETAILS:*
🔧 *Service Type:* ${reminder.serviceType || 'N/A'}
   ${serviceDescriptions[reminder.serviceType] || ''}
📅 *Due Date:* ${formatDate(reminder.dueDate)}
🛣️ *Due Mileage:* ${formatMileage(reminder.dueMileage)}
⚠️ *Priority:* ${reminder.priority || 'Medium'}

*VEHICLE INFORMATION:*
🚘 *Make/Model:* ${vehicle.make || 'N/A'} ${vehicle.model || 'N/A'}
🔢 *Registration:* ${vehicle.registrationNumber || 'N/A'}

${reminder.notes ? `*TECHNICIAN NOTES:*\n📝 ${reminder.notes}\n` : ''}
*ESTIMATED COST:* Rs. ${reminder.estimatedCost?.toLocaleString() || 'Not specified'}

*CURRENT STATUS:* ${reminder.status === 'Completed' ? '✅ Completed' : '🟡 Pending'}

For appointments or inquiries, please contact:
📞 (+94) 77 123 4567
💬 Reply to this message

Thank you for choosing *AutoDrive* for your vehicle care needs.

Drive safe and stay confident! 🏁  
*AutoDrive Team*
`;

    // Send message
    await client.sendMessage(formattedNumber, message);
    console.log(`WhatsApp notification sent to ${formattedNumber}`);
    return true;
  } catch (error) {
    console.error('Failed to send WhatsApp notification:', error);
    return false;
  }
};

// Helper function to format phone numbers
const formatPhoneNumber = (phoneNumber) => {
  if (!phoneNumber) return null;
  
  // Remove all non-digit characters
  const digitsOnly = phoneNumber.replace(/\D/g, '');
  
  // Handle Sri Lankan numbers (assume numbers starting with 0 are local)
  if (digitsOnly.startsWith('0') && digitsOnly.length === 10) {
    return `94${digitsOnly.substring(1)}@c.us`;
  }
  
  // Handle international numbers (must include country code)
  if (digitsOnly.length >= 10) {
    return `${digitsOnly}@c.us`;
  }
  
  return null;
};

// Helper method to predict optimal service date
const predictOptimalServiceDate = async (vehicle, serviceType) => {

  const modelPath = path.resolve(__dirname, '../controllers/ai_model/service_date_model.pkl');
  const scriptPath = path.resolve(__dirname, '../controllers/ai_model/predict_service_date.py');

  return new Promise((resolve, reject) => {
    const command = `python "${scriptPath}" "${modelPath}" ${vehicle.mileage} ${vehicle.lastServiceMileage} "${serviceType}" "${vehicle.make}" ${vehicle.year}`;

    exec(command, (error, stdout, stderr) => {
      if (error) {
        console.error("Error:", stderr);
        const fallback = new Date();
        fallback.setMonth(fallback.getMonth() + 6);
        resolve(fallback);
        return;
      }

      // stdout should now be JUST the number (e.g. "186.80")
      const days = parseFloat(stdout.trim());
      
      if (isNaN(days)) {
        console.error("Invalid days value:", stdout);
        const fallback = new Date();
        fallback.setMonth(fallback.getMonth() + 6);
        resolve(fallback);
        return;
      }

      // Apply reasonable bounds (1-12 months)
      const boundedDays = Math.max(30, Math.min(days, 365));
      
      const prediction = new Date();
      prediction.setDate(prediction.getDate() + boundedDays);
      
      resolve(prediction);
    });
  });
};

// Updated sendServiceNotification with safe date handling
const sendServiceNotification = (email, vehicle, reminder) => {
  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_APP_PASSWORD
      }
    });

    // Safe date formatting
    const formatDate = (date) => {
      if (!date) return 'Not specified';
      try {
        const dateObj = date instanceof Date ? date : new Date(date);
        return dateObj.toLocaleDateString();
      } catch (e) {
        console.error('Date formatting error:', e);
        return 'Invalid date';
      }
    };

    const mailOptions = {
      from: process.env.EMAIL_FROM || 'Vehicle Management System <noreply@example.com>',
      to: email,
      subject: `Service Reminder: ${reminder.serviceType} for ${vehicle.make} ${vehicle.model}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #ddd; border-radius: 5px;">
          <h2 style="color: #333;">Service Reminder</h2>
          <p><strong>Vehicle:</strong> ${vehicle.make} ${vehicle.model} (${vehicle.registrationNumber})</p>
          <p><strong>Service Type:</strong> ${reminder.serviceType}</p>
          <p><strong>Due Date:</strong> ${formatDate(reminder.dueDate)}</p>
          <p><strong>Priority:</strong> ${reminder.priority || 'Medium'}</p>
          ${reminder.notes ? `<p><strong>Notes:</strong> ${reminder.notes}</p>` : ''}
          <p style="margin-top: 20px; color: #666;">
            This is an automated reminder from the Vehicle Management System.
          </p>
        </div>
      `
    };

    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error('Error sending service reminder email:', error);
      } else {
        console.log('Service reminder email sent:', info.response);
      }
    });
  } catch (err) {
    console.error('Error in sendServiceNotification:', err);
  }
};

// Create a new service reminder
exports.createServiceReminder = async (req, res) => {
  try {
    const { vehicle, serviceType, dueDate, dueMileage, priority, notes, estimatedCost, serviceProvider, recurringInterval } = req.body;

    // Validate required fields
    const missingFields = [];
    if (!vehicle) missingFields.push("vehicle");
    if (!serviceType) missingFields.push("serviceType");
    if (!dueDate && !dueMileage) missingFields.push("dueDate or dueMileage");

    if (missingFields.length > 0) {
      return res.status(400).json({ 
        message: "Missing required fields",
        missingFields 
      });
    }

    // Check if vehicle exists
    const vehicleExists = await Vehicle.findById(vehicle);

    if (!vehicleExists) {
      return res.status(404).json({ message: "Vehicle not found" });
    }

    // Create new reminder
    const newReminder = new ServiceReminder({
      vehicle,
      serviceType,
      dueDate,
      dueMileage,
      priority: priority || 'Medium',
      notes,
      estimatedCost,
      serviceProvider,
      recurringInterval
    });

    await newReminder.save();

    // Send notification to owner if exists
    if (vehicleExists.owner) {
      const owner = await Owner.findById(vehicleExists.owner);
      if (owner) {
        if (owner.email) {
          sendServiceNotification(owner.email, vehicleExists, newReminder);
        }
        if (owner.contact) {
          sendWhatsAppNotification(owner.contact, vehicleExists, newReminder);
        }
      }
    }

    res.status(201).json(newReminder);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

// Get all service reminders
exports.getAllServiceReminders = async (req, res) => {
  try {
    const reminders = await ServiceReminder.find().populate('vehicle', 'make model registrationNumber');
    res.json(reminders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Get service reminders by vehicle ID
exports.getRemindersByVehicle = async (req, res) => {
  try {
    const reminders = await ServiceReminder.find({ vehicle: req.params.vehicleId })
      .populate('vehicle', 'make model registrationNumber')
      .sort({ dueDate: 1 });

    if (!reminders.length) {
      return res.status(404).json({ message: "No reminders found for this vehicle" });
    }

    res.json(reminders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Get a single service reminder by ID
exports.getServiceReminder = async (req, res) => {
  try {
    const reminder = await ServiceReminder.findById(req.params.id).populate('vehicle');
    
    if (!reminder) {
      return res.status(404).json({ message: "Service reminder not found" });
    }

    res.json(reminder);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Update a service reminder
exports.updateServiceReminder = async (req, res) => {
  try {
    const { id } = req.params;
    
    const updateData = req.body;

    // Validate at least one due field exists if updating
    if (updateData.dueDate === null && updateData.dueMileage === null) {
      return res.status(400).json({ 
        message: "Either dueDate or dueMileage must be provided" 
      });
    }

    const updatedReminder = await ServiceReminder.findByIdAndUpdate(
      id, 
      updateData, 
      { new: true, runValidators: true }
    ).populate('vehicle');

    if (!updatedReminder) {
      return res.status(404).json({ message: "Service reminder not found" });
    }

    // Send notification if status changed to pending and vehicle has owner
    if (updateData.status === 'Pending' && updatedReminder.vehicle.owner) {
      const owner = await Owner.findById(updatedReminder.vehicle.owner);
      if (owner && owner.email) {
        sendServiceNotification(owner.email, updatedReminder.vehicle, updatedReminder);
      }
    }

    res.json(updatedReminder);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

// Delete a service reminder
exports.deleteServiceReminder = async (req, res) => {
  try {
    const deletedReminder = await ServiceReminder.findByIdAndDelete(req.params.id);
    
    if (!deletedReminder) {
      return res.status(404).json({ message: "Service reminder not found" });
    }

    res.json({ message: "Service reminder deleted successfully" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Mark service reminder as completed
exports.markAsCompleted = async (req, res) => {
  try {
    const { id } = req.params;
    const { actualServiceDate, actualServiceMileage, notes } = req.body;

    const reminder = await ServiceReminder.findById(id).populate('vehicle');
    if (!reminder) {
      return res.status(404).json({ message: "Service reminder not found" });
    }

    // Update reminder with completion details
    reminder.status = 'Completed';
    reminder.completedAt = new Date();
    if (actualServiceDate) reminder.actualServiceDate = actualServiceDate;
    if (actualServiceMileage) reminder.actualServiceMileage = actualServiceMileage;
    if (notes) reminder.notes = notes;

    // If recurring, calculate next service date/mileage
    if (reminder.recurringInterval) {
      // Parse the interval (format: "3 months", "6 months", "1 year", "5000 miles", etc.)
      const intervalParts = reminder.recurringInterval.split(' ');
      const intervalValue = parseInt(intervalParts[0]);
      const intervalUnit = intervalParts[1];

      // Get the base date to calculate from (user provided or current date)
      const baseDate = actualServiceDate ? new Date(actualServiceDate) : new Date();
      
      // Calculate based on interval type
      if (intervalUnit === 'months' || intervalUnit === 'year' || intervalUnit === 'years') {
        // Time-based interval (months or years)
        const newDueDate = new Date(baseDate);
        
        if (intervalUnit === 'months') {
          newDueDate.setMonth(newDueDate.getMonth() + intervalValue);
        } else {
          newDueDate.setFullYear(newDueDate.getFullYear() + intervalValue);
        }
        
        reminder.dueDate = newDueDate;
        
        // If user provided actualServiceMileage, add default 1000 miles increment
        if (actualServiceMileage) {
          reminder.dueMileage = parseInt(actualServiceMileage) + 1000;
        } else {
          // Keep existing mileage if no actual mileage provided
          reminder.dueMileage = reminder.dueMileage || null;
        }
      } 
      else if (intervalUnit === 'miles' || intervalUnit === 'km') {
        // Mileage-based interval - add the interval value to the actual service mileage
        if (actualServiceMileage) {
          reminder.dueMileage = parseInt(actualServiceMileage) + intervalValue;
        } else {
          // If no actual mileage provided but dueMileage exists, increment that
          reminder.dueMileage = reminder.dueMileage ? reminder.dueMileage + intervalValue : intervalValue;
        }
        
        // Set default due date to 6 months from the service date for mileage-based intervals
        const defaultDueDate = new Date(baseDate);
        defaultDueDate.setMonth(defaultDueDate.getMonth() + 6);
        reminder.dueDate = defaultDueDate;
      }
      
      // Reset status for the next occurrence
      reminder.status = 'Pending';
    }

    await reminder.save();

    // Send WhatsApp completion notification to owner if exists
    if (reminder.vehicle.owner) {
      const owner = await Owner.findById(reminder.vehicle.owner);
      if (owner && owner.contact) {
        // Format dates for display
        const formatDate = (date) => {
          if (!date) return 'Not specified';
          try {
            const dateObj = date instanceof Date ? date : new Date(date);
            return dateObj.toLocaleDateString('en-US', {
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            });
          } catch (e) {
            return 'Invalid date';
          }
        };

        // Format mileage for display
        const formatMileage = (mileage) => {
          return mileage ? `${mileage.toLocaleString()} km` : 'Not specified';
        };

        // Create WhatsApp message
        const message = `
🚗 *AUTODRIVE SERVICE COMPLETION* 🚗

Dear Valued Customer,

Your vehicle service has been successfully completed.

*SERVICE DETAILS:*
🔧 *Service Type:* ${reminder.serviceType || 'N/A'}
📅 *Completed On:* ${formatDate(actualServiceDate || reminder.completedAt)}
🛣️ *Service Mileage:* ${formatMileage(actualServiceMileage)}

*VEHICLE INFORMATION:*
🚘 *Make/Model:* ${reminder.vehicle.make || 'N/A'} ${reminder.vehicle.model || 'N/A'}
🔢 *Registration:* ${reminder.vehicle.registrationNumber || 'N/A'}

${notes ? `*TECHNICIAN NOTES:*\n📝 ${notes}\n` : ''}

${reminder.recurringInterval ? `
*NEXT SERVICE REMINDER:*
${reminder.dueDate ? `📅 *Scheduled Date:* ${formatDate(reminder.dueDate)}\n` : ''}
${reminder.dueMileage ? `🛣️ *Next Service Mileage:* ${formatMileage(reminder.dueMileage)}\n` : ''}
🔄 *Recurring Interval:* ${reminder.recurringInterval}
` : ''}

Thank you for choosing *AutoDrive* for your vehicle care needs.

Drive safe and stay confident! 🏁  
*AutoDrive Team*
        `;

        console.log(owner.contact);
        
        // Send WhatsApp message
        await sendWhatsAppNotification(owner.contact, reminder.vehicle, {
          ...reminder.toObject(),
          actualServiceDate,
          actualServiceMileage,
          notes
        });
      }
    }

    res.json({
      message: "Service reminder marked as completed and updated",
      reminder
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

// Get overdue service reminders
exports.getOverdueReminders = async (req, res) => {
  try {
    const today = new Date();
    const reminders = await ServiceReminder.find({
      status: 'Pending',
      $or: [
        { dueDate: { $lte: today } },
        { 
          $expr: { 
            $and: [
              { $ne: ['$dueMileage', null] },
              { $lte: ['$dueMileage', '$vehicle.mileage'] }
            ]
          } 
        }
      ]
    }).populate('vehicle');

    res.json(reminders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Get service reminders by status
exports.getRemindersByStatus = async (req, res) => {
  try {
    const { status } = req.params;
    const validStatuses = ['Pending', 'Completed', 'Overdue'];
    
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ 
        message: "Invalid status", 
        validStatuses 
      });
    }

    let query = { status };
    
    // Special handling for Overdue status
    if (status === 'Overdue') {
      const today = new Date();
      query = {
        status: 'Pending',
        $or: [
          { dueDate: { $lte: today } },
          { 
            $expr: { 
              $and: [
                { $ne: ['$dueMileage', null] },
                { $lte: ['$dueMileage', '$vehicle.mileage'] }
              ]
            } 
          }
        ]
      };
    }

    const reminders = await ServiceReminder.find(query).populate('vehicle');
    res.json(reminders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Generate service reminders automatically based on vehicle data
exports.generateAutoReminders = async (req, res) => {
  try {
    const vehicles = await Vehicle.find().populate('owner');
    let remindersCreated = 0;

    for (const vehicle of vehicles) {
      // Predict next service date based on vehicle data
      const nextServiceDate = await predictOptimalServiceDate(vehicle, 'Oil Change');
      
      // Check if similar reminder already exists
      const existingReminder = await ServiceReminder.findOne({
        vehicle: vehicle._id,
        serviceType: 'Oil Change',
        status: 'Pending'
      });

      if (!existingReminder) {
        const newReminder = new ServiceReminder({
          vehicle: vehicle._id,
          serviceType: 'Oil Change',
          dueDate: nextServiceDate,
          priority: 'Medium',
          isSystemGenerated: true,
          recurringInterval: '6 months'
        });

        await newReminder.save();
        remindersCreated++;

        // Notify owner
        if (vehicle.owner && vehicle.owner.email) {
          sendServiceNotification(vehicle.owner.email, vehicle, newReminder);
        }
      }
    }

    res.json({ 
      message: `Auto-generated ${remindersCreated} service reminders`,
      remindersCreated
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

// Get service type counts
exports.getServiceTypeCounts = async (req, res) => {
  try {
    const typeCounts = await ServiceReminder.aggregate([
      { 
        $group: { 
          _id: "$serviceType", 
          count: { $sum: 1 } 
        } 
      },
      { 
        $project: { 
          _id: 0, 
          serviceType: "$_id", 
          count: 1 
        } 
      }
    ]);

    // Convert array to object for easier frontend consumption
    const result = typeCounts.reduce((acc, item) => {
      acc[item.serviceType] = item.count;
      return acc;
    }, {});

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Get service reminder status counts
exports.getStatusCounts = async (req, res) => {
  try {
    // Custom status calculation to include Overdue status
    const today = new Date();
    
    // Base status counts
    const statusCounts = await ServiceReminder.aggregate([
      { 
        $group: { 
          _id: "$status", 
          count: { $sum: 1 } 
        } 
      },
      { 
        $project: { 
          _id: 0, 
          status: "$_id", 
          count: 1 
        } 
      }
    ]);

    // Calculate overdue reminders
    const overdueReminders = await ServiceReminder.aggregate([
      { 
        $match: { 
          status: 'Pending',
          $or: [
            { dueDate: { $lte: today } },
            { 
              $expr: { 
                $and: [
                  { $ne: ['$dueMileage', null] },
                  { $lte: ['$dueMileage', '$vehicle.mileage'] }
                ]
              } 
            }
          ]
        } 
      },
      { $count: "overdueCount" }
    ]);

    // Convert array to object for easier frontend consumption
    const result = statusCounts.reduce((acc, item) => {
      acc[item.status] = item.count;
      return acc;
    }, {});

    // Add overdue count
    result.Overdue = overdueReminders[0]?.overdueCount || 0;

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Get detailed overdue reminders with vehicle information
exports.getOverdueReminderDetails = async (req, res) => {
  try {
    const today = new Date();
    const overdueReminders = await ServiceReminder.aggregate([
      { 
        $lookup: {
          from: 'vehicles', // Ensure this matches your vehicle collection name
          localField: 'vehicle',
          foreignField: '_id',
          as: 'vehicleDetails'
        }
      },
      { $unwind: '$vehicleDetails' },
      { 
        $match: { 
          status: 'Pending',
          $or: [
            { dueDate: { $lte: today } },
            { 
              $expr: { 
                $and: [
                  { $ne: ['$dueMileage', null] },
                  { $lte: ['$dueMileage', '$vehicleDetails.mileage'] }
                ]
              } 
            }
          ]
        } 
      },
      {
        $project: {
          serviceType: 1,
          dueDate: 1,
          dueMileage: 1,
          priority: 1,
          vehicle: {
            make: '$vehicleDetails.make',
            model: '$vehicleDetails.model',
            registrationNumber: '$vehicleDetails.registrationNumber',
            mileage: '$vehicleDetails.mileage'
          }
        }
      }
    ]);

    res.json(overdueReminders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};