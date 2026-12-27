SmartFace | Python, Flask and MongoDB
====================================

Live Demo (no installation required)
------------------------------------
https://smartface-attendance-system.leisurelymotor16.chatgpt.site

The online demo is an interactive browser-based preview using fictional sample
records. It does not run the Python/Flask backend or connect to MongoDB.
To test the actual Python and MongoDB application, follow the local setup below.

Start on Windows x64
--------------------
1. Right-click the ZIP, choose Extract All and open the extracted SmartFace folder.
2. Double-click RUN.bat. If you use a VS Code terminal in that folder, run

   .\RUN.bat

3. Keep the terminal open. If the browser does not open, copy the address on
   the "Open" line into Chrome or Edge. The usual address is http://127.0.0.1:3000/
   and the app chooses another free port if needed. Press Ctrl+C to stop.

Windows x64 Python and the required Python packages are in runtime/python.
You do not need Node.js, npm, XAMPP or a separate Python installation for RUN.bat.
The first run needs internet if it has to download MongoDB (about 30 MB).
If a download fails, check your connection and try again.

Try the attendance system
-------------------------
* Open Admin Login and choose Fill demo credentials. The included demo account
  uses admin@smartface.com with password Admin@123.
* Choose Add New Student and enter the student's details. Start the camera,
  allow access, capture the face and choose Register Student.
* From the home page, select Mark Attendance and then Start Scanning.
  Only the first match for a student on a given date creates an entry.
* Use Student Login with the student's roll number and registered email.
* Restarting the server ends active sessions. Sign in again to continue.

Where data goes
---------------
The database name is smartface. MongoDB is the only database. A running local
MongoDB server at 127.0.0.1:27017 is used on first launch if available. Otherwise
the app starts its own local MongoDB on a free port, storing records under
data/mongodb. The terminal prints the current address for MongoDB Compass.
The app remembers this choice in data/mongo-source.txt.

A configured MONGODB_URI takes precedence. MONGODB_DB can change the database
name. Only point the app at a private server you control. Original JSON data
is imported once into empty collections. Later changes are saved in MongoDB.

If you used the previous MongoDB version
----------------------------------------
For a separate MongoDB service, start the same server and use the same
database. For a project-local database, close the old app first. Keep a
backup and copy its data folder into a fresh extraction of this version
before first launch. Use the same MongoDB server version with your existing
database files. Do not open the same database folder in two apps at once.
Records created separately on a laptop cannot be included in this download.

Python source guide
-------------------
app.py                     Starts Flask through Waitress and serves the website.
smartface/auth.py          Admin and student login, session checks and logout.
smartface/students.py      Student management and personal attendance history.
smartface/attendance.py    Face scans, duplicate checks, logs and reports.
smartface/face_match.py    Euclidean distance comparison in Python.
smartface/storage.py       PyMongo indexes, original data import and password hashing.
smartface/mongo_server.py  Connection, local startup and shutdown of MongoDB.
smartface/portable.py      Verified first-time MongoDB download for Windows x64.
public/                    Existing HTML, CSS, JavaScript and three face models.

The camera runs in the browser. face-api.js and TensorFlow.js locate a face,
find 68 landmarks and compute a 128-number descriptor. Python compares this
descriptor with registered records. It accepts the nearest distance up to
0.55. The displayed percentage is a similarity score. The original homepage
figures are demo text and have not been validated as accuracy or speed tests.

Optional developer setup
------------------------
To use your own Python 3.12 to 3.14 environment, install the dependencies once
and start the app using these commands in the extracted SmartFace folder.

   python -m pip install -r requirements.txt
   python app.py

On Linux or macOS provide MongoDB through a running instance, mongod on PATH,
or MONGODB_URI. The Windows launcher is only for Windows x64.

Troubleshooting
---------------
* Open the printed web address. Opening index.html directly skips the API.
* If the camera is busy, close other camera apps and allow camera access.
* If the local server will not start, check data/mongod.log and close any
  previous SmartFace window. Missing MSVCP140 or VCRUNTIME140 libraries may
  require the Microsoft Visual C++ x64 Redistributable.
* If the saved MongoDB service is offline, restart that service before opening
  SmartFace again. The launcher does not silently switch databases.

Privacy and safe use
--------------------
Keep all real student details, face descriptors and database records private.
Do not commit local data, environment files, credentials or database backups.
Use consent-based registration and the local demo credentials only for testing.
Do not expose the local Flask or MongoDB services to the public internet without
production-grade authentication and security. The public browser demo above
uses fictional sample records and is separate from the local database.

The portable runtime is CPython 3.14.11 for Windows x64 from python.org.
Its license is in runtime/python/LICENSE.txt. Package notices are included
in runtime/python/packages. The MongoDB download comes from fastdl.mongodb.org
and includes MongoDB Community license and third-party notices.
