require('dotenv').config();
const { google } = require('googleapis');
const moment = require('moment-timezone');
const fs = require('fs');

// Config
const config = {
  appointmentsPerSecond: 5,
  daysAhead: 30,
  duration: 60,
  timezone: 'America/New_York',
  businessHoursStart: 9,
  businessHoursEnd: 17,
};

const NAMES = [
  'John Smith', 'Jane Doe', 'Robert Johnson', 'Emily Davis',
  'Michael Brown', 'Sarah Wilson', 'David Martinez', 'Linda Taylor',
  'James Anderson', 'Patricia Thomas',
];

const SERVICES = ['Plumbing', 'Electrical', 'HVAC', 'Carpentry', 'Painting', 'Roofing'];

// Helpers
function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomAppointmentTime() {
  const now = moment.tz(config.timezone);
  let date;

  do {
    // Random offset between 1 day and 3 years from today — expands naturally over time
    const maxDays = 365 * 3;
    const offset = Math.floor(Math.random() * maxDays) + 1;
    date = now.clone().add(offset, 'days').startOf('day');
  } while (date.day() === 0 || date.day() === 6);

  const maxHour = config.businessHoursEnd - config.duration / 60;
  const hour = Math.floor(Math.random() * (maxHour - config.businessHoursStart + 1)) + config.businessHoursStart;
  const minute = Math.random() < 0.5 ? 0 : 30;

  date.set({ hour, minute, second: 0, millisecond: 0 });
  return date;
}

function generateAppointment() {
  const name = randomItem(NAMES);
  const service = randomItem(SERVICES);
  const start = randomAppointmentTime();
  const end = start.clone().add(config.duration, 'minutes');
  return { name, service, start, end };
}

// Google Calendar Auth
function getCalendarClient() {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!fs.existsSync(keyPath)) {
    throw new Error('Service account key not found at: ' + keyPath + '\nAdd your google-key.json file and update .env');
  }
  const key = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const auth = new google.auth.GoogleAuth({
    credentials: key,
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
  return google.calendar({ version: 'v3', auth });
}

// Booking
async function bookAppointment(calendar, appt, index) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  const event = {
    summary: appt.service + ' - ' + appt.name,
    description: 'Auto-booked by demo bot',
    start: {
      dateTime: appt.start.toISOString(),
      timeZone: config.timezone,
    },
    end: {
      dateTime: appt.end.toISOString(),
      timeZone: config.timezone,
    },
  };

  await calendar.events.insert({ calendarId, requestBody: event });
}

// Main
async function main() {
  let calendar;
  let calendarReady = false;

  try {
    calendar = getCalendarClient();
    calendarReady = true;
    console.log('[OK] Connected to Google Calendar\n');
  } catch (err) {
    console.warn('[WARN] Google Calendar not available: ' + err.message);
    console.warn('   Running in dry-run mode (no real events will be created)\n');
  }

  const intervalMs = 1000 / config.appointmentsPerSecond;
  const apiDelayMs = 200;

  let count = 0;
  let failed = 0;

  console.log('Bot running... Press Ctrl+C to stop.\n');

  const interval = setInterval(async () => {
    count++;
    const index = count;
    const appt = generateAppointment();
    const timeLabel = appt.start.format('h:mm A');
    const dateLabel = appt.start.format('YYYY-MM-DD');

    console.log('#' + index + ' | ' + appt.name + ' | ' + appt.service + ' | ' + dateLabel + ' | ' + timeLabel);

    if (calendarReady) {
      setTimeout(async () => {
        try {
          await bookAppointment(calendar, appt, index);
        } catch (err) {
          failed++;
          console.error('   FAILED #' + index + ': ' + err.message);
        }
      }, index * apiDelayMs);
    }
  }, intervalMs);

  process.on('SIGINT', () => {
    clearInterval(interval);
    console.log('\n-------------------------------------');
    console.log('STOPPED!');
    console.log('Total booked: ' + count);
    console.log('Failed: ' + failed);
    console.log('-------------------------------------');
    process.exit(0);
  });
}


main().catch(err => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
