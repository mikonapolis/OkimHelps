
# OkimHelps

### Intelligent Support. Exceptional Service.

OkimHelps is a full-stack IT Service Management (ITSM) platform designed to streamline technical support operations, manage service requests, monitor service-level agreements, and provide actionable performance insights.

The application features a premium enterprise-inspired interface with dark and light themes, role-based access control, and PostgreSQL database integration.

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)

## Overview

OkimHelps provides a centralized workspace for employees, IT technicians, and administrators to manage IT support services throughout the ticket lifecycle.

This project was developed as a personal portfolio project to demonstrate practical knowledge in full-stack web development, IT service management, database administration, and secure application design.

## Features

### IT Command Center

- Real-time dashboard statistics
- Ticket activity visualization
- Ticket priority distribution
- Recent support requests
- SLA performance monitoring

### Ticket Management

- Create and manage IT support tickets
- Ticket categorization and prioritization
- Technician assignment
- Status and resolution tracking
- Search, filtering, and pagination
- Public comments and internal notes
- Ticket activity history
- Ticket archival and restoration

### User and Department Management

- Role-based access control
- Administrator, technician, and employee accounts
- User registration and authentication
- Account activation and deactivation
- Department management
- User role administration

### Knowledge Base

- Create and publish technical support articles
- Article categorization
- Search and filtering
- Draft and published articles
- Article view tracking
- Helpful and unhelpful feedback
- Popular article recommendations

### SLA Management

- Priority-based SLA policies
- First-response deadline tracking
- Resolution deadline tracking
- SLA compliance monitoring
- At-risk and overdue ticket identification
- Configurable SLA targets

### Reports and Analytics

- Executive summary statistics
- Daily and monthly ticket trends
- Department performance reporting
- Technician workload analysis
- Ticket category and priority distribution
- SLA compliance reporting
- Knowledge Base analytics
- Custom reporting periods
- CSV report exports

### Security

- bcrypt password hashing
- Server-side authentication
- PostgreSQL-backed session storage
- Role-based authorization
- Parameterized SQL queries
- Server-side input validation
- HTTP security headers using Helmet
- API rate limiting
- Request origin validation
- Restricted database account
- Administrative and ticket audit logging
- Environment-based secret management

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Data Visualization | Chart.js |
| Icons | Font Awesome |
| Authentication | bcrypt, Express Session |
| Session Storage | connect-pg-simple |
| Security | Helmet, Express Rate Limit |
| Development | Visual Studio Code, Nodemon |
| Database Administration | pgAdmin |
| Version Control | Git, GitHub |

## System Architecture

    Client Browser
          |
          v
    HTML / CSS / JavaScript
          |
          v
    Express.js REST API
          |
          v
    Authentication and Security Middleware
          |
          v
    Application Controllers
          |
          v
    PostgreSQL Database

## User Roles

| Feature | Admin | Technician | Employee |
|---|---|---|---|
| Access Dashboard | Yes | Yes | Yes |
| Create Tickets | Yes | Yes | Yes |
| View All Tickets | Yes | Restricted | No |
| View Own Requests | Yes | Yes | Yes |
| Assign Technicians | Yes | No | No |
| Update Assigned Tickets | Yes | Yes | No |
| Manage Users | Yes | No | No |
| Manage Departments | Yes | No | No |
| Archive and Restore Tickets | Yes | No | No |
| Read Knowledge Base | Yes | Yes | Yes |
| Manage Knowledge Articles | Yes | Restricted | No |
| Monitor Accessible SLA | Yes | Yes | Yes |
| Configure SLA Policies | Yes | No | No |
| Access Reports | Yes | No | No |
| Export Reports | Yes | No | No |

## Project Structure

    OkimHelps/
    ├── config/
    ├── controllers/
    ├── database/
    ├── middleware/
    ├── routes/
    ├── public/
    │   ├── css/
    │   ├── js/
    │   ├── index.html
    │   ├── login.html
    │   ├── tickets.html
    │   ├── archived.html
    │   ├── knowledge.html
    │   ├── sla.html
    │   ├── reports.html
    │   ├── users.html
    │   └── departments.html
    ├── .env.example
    ├── .gitignore
    ├── package.json
    ├── package-lock.json
    ├── server.js
    └── README.md

## Local Installation

### Prerequisites

- Node.js
- npm
- PostgreSQL
- Git
- pgAdmin or another PostgreSQL administration tool

### Install Dependencies

Clone this repository and open the project directory.

Run:

    npm ci

### Configure PostgreSQL

Create a PostgreSQL database named helpdesk_db.

Execute the database schema and migration scripts in dependency order.

Create a restricted application database account and configure the required database privileges.

### Configure Environment Variables

Create a .env file using .env.example as a template.

    PORT=3000
    NODE_ENV=development
    APP_ORIGIN=http://localhost:3000

    DB_HOST=localhost
    DB_PORT=5432
    DB_NAME=helpdesk_db
    DB_USER=helpdesk_app
    DB_PASSWORD=your_database_password
    DB_SSL=false

    SESSION_SECRET=your_random_session_secret

Generate a secure session secret before starting the application.

Never commit actual credentials to the repository.

### Start the Application

For development:

    npm run dev

For standard execution:

    npm start

Open:

    http://localhost:3000

## Development Status

The major application modules have been implemented.

The project is currently undergoing interface refinement, security testing, regression testing, and production deployment preparation.

## Future Enhancements

- Email notifications
- Customizable notification preferences
- Asset and inventory management
- Incident and problem management
- Automated ticket routing
- Advanced reporting
- Persistent theme preferences
- Automated testing
- Improved accessibility
- Containerized deployment

## Disclaimer

OkimHelps is a personal educational and portfolio project.

It is not currently certified or independently audited for production enterprise use. Additional security assessments and operational testing are recommended before handling real organizational data.
