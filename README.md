# Rebound - Lost & Found Platform

**Live application:** [rebound-tau-dun.vercel.app](https://rebound-tau-dun.vercel.app/)

Rebound is a smart Lost & Found platform designed to reconnect people with their lost belongings efficiently and securely. It bridges the gap between those who lose items and those who find them through a modern, user-friendly interface with advanced verification and safety features.

## 🚀 Key Features

### 🔍 Smart Matching
- **Automatic Matching**: The system intelligently matches lost item reports with found item listings based on category, location, and description.
- **Visual Search**: Upload photo support for accurate item identification.

### 🛡️ Safe & Secure Recovery
- **Safe Meetup Points**: No more sharing personal addresses. The system suggests safe, public locations (e.g., Security Offices, Help Desks) for item exchange.
- **Help Desk Handover**: Finders can hand items over to designated Help Desks, ending their responsibility immediately.
- **Two-Way Verification**: 
    - **Direct Exchange**: Secure OTP verification between Owner and Finder at the meetup spot.
    - **Help Desk**: Owners assert their claim at the Help Desk using a secure system-generated code.

### 🗺️ Interactive Map
- **Live Tracking**: View lost and found items on an interactive map.
- **Clustered View**: Efficiently browse items in high-density areas.

## 🛠️ Tech Stack

**MERN Stack**:
- **Frontend**: React (Vite), TailwindCSS, Framer Motion
- **Backend**: Node.js, Express.js
- **Database**: MongoDB (Mongoose)
- **Real-time**: Socket.io (for live updates/tracking - planned)

## 📦 Project Structure

```bash
rebound/
├── client/         # React Frontend
├── server/         # Express Backend
├── scripts/        # Utility scripts
└── package.json    # Root configuration
```

## 🏁 Getting Started

### Prerequisites
- Node.js (v22.x)
- MongoDB (running locally or cloud URI)

### Installation

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/Akash-gosain07/Rebound.git
    cd rebound
    ```

2.  **Install dependencies**:
    ```bash
    # Install server dependencies
    cd server && npm install
    
    # Install client dependencies
    cd ../client && npm install
    
    # Go back to root
    cd ..
    ```

3.  **Environment Setup**:
    - Configure `server/.env` (see `.env.example`).
    - Configure `client/.env` (see `.env.example`).

### Running the App

The project uses `concurrently` to run both client and server from the root.

```bash
# Start both Client and Server (Development Mode)
npm run dev
```

- **Frontend**: [http://localhost:5173](http://localhost:5173)
- **Backend**: [http://localhost:4000](http://localhost:4000)

## 🤝 Contributing

Contributions are welcome! Please fork the repository and submit a pull request, do give us insights to make it better, working to built a new world.


## V2 release and deployment
Use Vercel project root = repository root, framework Vite, Node 22, build command npm run build, output client/dist. Leave VITE_API_BASE_URL unset for same-origin deployment. Configure MONGO_URI, JWT_SECRET (32+ characters), CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in Vercel environment settings. GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID are optional and require authorized origins. PUBLIC_MEETUP_POINTS is optional JSON array of real operator-confirmed public places with label, lat, lng, address. Do not invent coordinates. CLIENT_URL is optional comma-separated allowed frontend origins.

Preview acceptance: /api/health and /api/items must return JSON; refresh /map; verify signup and resend with a real mailbox; report with a photo and reload; use two verified accounts for claim, location proposal, confirmation, chat, OTP and recovery; verify a third account cannot read the match. Help-desk custody is intentionally unavailable until independent staff authorization is implemented. Chat uses REST polling rather than a persistent Vercel WebSocket.

CI: .github/workflows/rebound-ci.yml builds the app and runs API smoke tests. These are not a replacement for database-backed acceptance tests. Do not promote a failed preview to production. Rotate previously committed secrets; do not paste them into chat or commit them. Existing disk-stored image URLs may require migration.
