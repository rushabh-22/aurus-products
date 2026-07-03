# DoKrunch Frontend

A modern, responsive frontend application for document processing and loan application management, built with Next.js and designed for optimal user experience.

## 🚀 Features

- **Document Management**: Upload, view, and process various document types
- **Loan Application Forms**: Interactive 1003 forms with validation
- **Real-time Processing**: Live status updates and progress tracking
- **Responsive Design**: Optimized for desktop, tablet, and mobile devices
- **Social Authentication**: Google, Microsoft and LinkedIn login integration
- **Document Vault**: Secure document storage and management
- **Processing History**: Comprehensive tracking of document processing
- **Role-based Access**: Different interfaces for applicants, processors, and admins

## ⚡ Quick Start

### 1. Clone and Install

```bash
git clone https://github.com/engaurus/DoKrunch-Frontend.git
cd dokrunch-frontend
npm install
```

### 2. Environment Setup

Create a `.env.local` file in the project root with your configuration variables.

### 3. Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application.

### 4. Production Build

```bash
npm run build
npm start
```

## 🔧 Development Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Start production server
npm start

# Clear Next.js cache
Remove-Item -Recurse -Force .next  # Windows PowerShell
rm -rf .next                       # Linux/macOS

# Lint code
npm run lint

# Type checking
npm run type-check
```