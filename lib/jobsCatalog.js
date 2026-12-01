/**
 * Default open roles. On every start the server adds any role whose slug is
 * missing (see db.seedDefaultJobs), so these always appear on /careers — even
 * on serverless hosts where the database is recreated.
 *
 * To change a role, edit it here. To stop hiring for one, remove it from this
 * list (and close it in the admin panel if it already exists locally).
 */

const COMMON_BENEFITS = [
  "Work on real client products across AI, cloud, web and mobile",
  "Flexible, remote-friendly working",
  "Mentorship from a small, senior team",
  "Learning budget for courses and certifications",
].join("\n");

const BASE = {
  location: "India (Remote)",
  work_mode: "remote",
  employment_type: "full_time",
  benefits: COMMON_BENEFITS,
  status: "published",
};

const DEFAULT_JOBS = [
  {
    slug: "frontend-developer",
    title: "Frontend Developer",
    department: "Engineering",
    short_description: "Build fast, accessible web interfaces with React and Next.js.",
    description:
      "You will turn designs into polished, responsive interfaces for client websites, dashboards and web apps. You'll work closely with designers and backend engineers to ship features that feel fast and look great on every device.",
    requirements: [
      "Strong HTML, CSS and modern JavaScript / TypeScript",
      "Hands-on experience with React (Next.js is a plus)",
      "Eye for detail in layout, typography and responsive design",
      "Comfortable consuming REST/GraphQL APIs",
      "Git and code-review workflow",
    ].join("\n"),
  },
  {
    slug: "backend-developer",
    title: "Backend Developer",
    department: "Engineering",
    short_description: "Design APIs and services with Node.js or Python and PostgreSQL.",
    description:
      "You will design and build the APIs, integrations and data models behind our client products — from authentication and payments to background jobs and third-party integrations.",
    requirements: [
      "Solid experience with Node.js (Express/Nest) or Python (FastAPI/Django)",
      "Relational databases, ideally PostgreSQL, and schema design",
      "REST API design, authentication and security basics",
      "Writing tests and debugging production issues",
      "Familiarity with Docker is a plus",
    ].join("\n"),
  },
  {
    slug: "ui-ux-designer",
    title: "UI/UX Designer",
    department: "Design",
    short_description: "Research, wireframe and design intuitive, conversion-focused products.",
    description:
      "You will own the experience from user research and flows to high-fidelity Figma designs and prototypes for web and mobile products, and work with developers to make sure it ships as designed.",
    requirements: [
      "A portfolio showing web and/or mobile product design",
      "Strong Figma skills, including components and auto-layout",
      "User research, wireframing and prototyping",
      "Understanding of accessibility and responsive design",
      "Clear communication of design decisions",
    ].join("\n"),
  },
  {
    slug: "devops-engineer",
    title: "DevOps Engineer",
    department: "Cloud & Infrastructure",
    short_description: "Own CI/CD, containers, Kubernetes and cloud reliability.",
    description:
      "You will build and run the infrastructure behind our products: CI/CD pipelines, containerised deployments, monitoring and cloud migrations with zero downtime.",
    requirements: [
      "Linux administration and shell scripting",
      "Docker and Kubernetes in production",
      "CI/CD tooling (GitHub Actions, GitLab CI or Jenkins)",
      "Infrastructure as code, ideally Terraform",
      "Monitoring, logging and incident response",
    ].join("\n"),
  },
  {
    slug: "data-analyst",
    title: "Data Analyst",
    department: "Data & Analytics",
    short_description: "Turn business data into dashboards, insights and decisions.",
    description:
      "You will work with clients' operational data to build reports and dashboards, find trends, and answer business questions that drive real decisions.",
    requirements: [
      "Strong SQL",
      "Experience with Power BI, Tableau or similar BI tools",
      "Python (pandas) or Excel for analysis",
      "Ability to explain findings clearly to non-technical people",
      "Data modelling or dbt experience is a plus",
    ].join("\n"),
  },
  {
    slug: "flutter-developer",
    title: "Flutter Developer",
    department: "Mobile",
    short_description: "Ship cross-platform Android and iOS apps with Flutter.",
    description:
      "You will build and maintain cross-platform mobile apps — from logistics tracking to school ERP apps — and take them through to Play Store and App Store releases.",
    requirements: [
      "Hands-on Flutter and Dart experience",
      "State management (Provider, Riverpod or Bloc)",
      "Integrating REST APIs and Firebase",
      "Publishing apps to Play Store and App Store",
      "Native Android/iOS knowledge is a plus",
    ].join("\n"),
  },
  {
    slug: "system-architect",
    title: "System Architect",
    department: "Engineering",
    short_description: "Design scalable, secure architectures for client platforms.",
    description:
      "You will shape the technical direction of our biggest projects: choosing the right architecture, reviewing designs, setting standards and guiding engineers from discovery through delivery.",
    requirements: [
      "Significant experience designing and delivering production systems",
      "Distributed systems, microservices and cloud architecture",
      "Data modelling, security and performance trade-offs",
      "Experience leading or mentoring engineering teams",
      "Excellent written and verbal communication with clients",
    ].join("\n"),
  },
  {
    slug: "ai-engineer",
    title: "AI Engineer",
    department: "AI & Automation",
    short_description: "Build AI agents, copilots and LLM-powered automation.",
    description:
      "You will design and ship AI features for clients — autonomous agents, retrieval-augmented assistants and workflow automation — and make them reliable in production.",
    requirements: [
      "Strong Python",
      "Hands-on work with LLM APIs (OpenAI, Claude, Gemini or open models)",
      "Retrieval/RAG, prompt design and evaluation",
      "Frameworks such as LangChain or AutoGen",
      "Shipping AI features behind real APIs, not only notebooks",
    ].join("\n"),
  },
  {
    slug: "cloud-developer",
    title: "Cloud Developer",
    department: "Cloud & Infrastructure",
    short_description: "Build cloud-native services and serverless apps on AWS.",
    description:
      "You will build cloud-native applications and services — serverless functions, managed databases, queues and storage — designed to scale and stay cost-efficient.",
    requirements: [
      "Experience building on AWS (Azure or GCP also welcome)",
      "Serverless services (Lambda, API Gateway) and managed databases",
      "A backend language such as Node.js, Python or Go",
      "Cloud security, IAM and cost awareness",
      "Cloud certification is a plus",
    ].join("\n"),
  },
].map((job) => ({ ...BASE, ...job }));

module.exports = { DEFAULT_JOBS };
