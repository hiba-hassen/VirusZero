# Virus Zéro
### Computer Virus Epidemic Simulation and Containment Analysis

Virus Zéro is an interactive cybersecurity simulation application developed as part of the **Mini-Projet P2**.

The project aims to simulate the propagation of a computer virus across a fictional network, evaluate containment decisions, and compare their consequences on network infection and critical service availability.

Rather than focusing exclusively on reducing the number of infected machines, Virus Zéro emphasizes the importance of maintaining essential services while limiting the spread of an incident.

---

## 1. Project Objectives

The main objectives are to:

- Model a fictional computer network and its connected machines.
- Simulate the propagation of a computer virus.
- Track machine states and propagation events.
- Allow users to isolate and restore machines.
- Analyze network and security criticality.
- Evaluate the consequences of containment decisions.
- Compare different simulations under identical initial conditions.
- Measure infection outcomes and priority service availability.
- Provide reproducible simulations using configurable random seeds.

## 2. Main Features

### Network Modeling
- Interactive network editor.
- Multiple topology templates.
- Machine and connection configuration.
- Network structure and connectivity analysis.

### Security Analysis
- Machine privilege and authentication attributes.
- Security exposure and vulnerability indicators.
- Security relationship and attack-path analysis.
- Network criticality analysis, including centrality and articulation points.

### Virus Propagation Simulation
- Configurable initial infection.
- Step-by-step simulation.
- Infection propagation attempts.
- Machine state tracking.
- Deterministic replay using random seeds.

### Containment Management
- Manual machine isolation.
- Manual machine restoration.
- Containment recommendations.
- Event journal documenting relevant actions and state changes.

Isolation does not automatically disinfect a machine. Restoring network connectivity does not automatically remove an existing infection.

### Experimental Analysis

Two main experiment modes are supported:

**In-incident containment**
- Baseline
- Uniform containment
- Network-aware containment
- Security-aware containment

**Preventive protection**
- Baseline
- Uniform protection
- Network-aware protection
- Security-aware protection

Experiments compare strategies under controlled conditions using reproducible seeds.

Metrics are presented separately to avoid declaring a strategy successful based only on the number of infected machines.

### Reports
- Simulation summaries.
- Infection progression.
- Propagation attempts.
- Network criticality indicators.
- Security analysis.
- Containment and service impact summaries.

---

## 3. Technology Stack

| Technology | Purpose |
|---|---|
| React | User interface |
| TypeScript | Application logic and type safety |
| Vite | Development server and production build |
| Zustand | Application state management |
| React Flow (@xyflow/react) | Interactive network visualization |
| Lucide React | Interface icons |
| Vitest | Automated testing |

---

## 4. Project Structure

```text
VirusZero/
├── public/
├── src/
│   ├── app/
│   ├── assets/
│   ├── components/
│   ├── engine/
│   │   ├── analysis/
│   │   ├── containment/
│   │   ├── experiments/
│   │   ├── network/
│   │   ├── propagation/
│   │   ├── security/
│   │   └── simulation/
│   ├── models/
│   ├── scenarios/
│   ├── store/
│   ├── styles/
│   └── utils/
├── package.json
└── vite.config.ts
```

The application separates its interface, data models, state management, and simulation engine to support modular development and testing.

---

## 5. Installation and Setup

### Prerequisites
- Node.js
- npm

### Clone the repository

```bash
git clone <repository-url>
cd VirusZero
```

### Install dependencies

```bash
npm install
```

### Start the development server

```bash
npm run dev
```

Open the local URL displayed in the terminal.

---

## 6. Testing and Validation

Virus Zéro uses Vitest for automated testing.

Run the complete test suite:

```bash
npx vitest run
```

Check TypeScript:

```bash
npx tsc --noEmit
```

Create a production build:

```bash
npm run build
```

At the latest recorded validation, the project passed:

- 193 automated tests across 16 test files.
- TypeScript type checking.
- Production build generation.

---

## 7. Reproducibility and Experimental Methodology

Each simulation scenario includes a configurable random seed.

Using the same scenario configuration and seed allows the simulation to reproduce the same stochastic conditions.

This enables controlled comparisons between containment decisions.

The evaluation considers multiple dimensions, including:

- Number of affected machines.
- Infection progression.
- Critical assets affected.
- Priority service availability.
- Network connectivity consequences.
- Containment actions.

A reduction in infected machines does not necessarily represent the best decision if it causes the loss of an essential service.

---

## 8. Demonstration Scenarios

The project includes demonstration scenarios designed to evaluate containment decisions.

### Scenario 1 — Priority Service Dilemma

A three-machine network:

```text
PC-A ─── PC-B ─── PC-C
```

- PC-A starts infected.
- PC-B hosts the priority service.
- PC-C is an ordinary workstation.

The experiment compares isolating PC-A against isolating PC-B before the first propagation.

### Scenario 2 — Critical Intermediate Machine

A larger network:

```text
             ┌── SRV-01
             │
PC-01 ─── PC-02 ─── PC-03
             │
             └── PC-04
```

- PC-01 starts infected.
- PC-02 connects the network branches.
- SRV-01 hosts the priority service.
- PC-03 and PC-04 represent additional workstations.

The experiment evaluates the consequences of isolating the infected source versus isolating the intermediate machine.

*These are the intended demonstration configurations. Their availability in the application depends on successful scenario creation and saving.*

---

## 9. Project Scope and Limitations

Virus Zéro is an educational simulation, not a production antivirus or network protection product.

Its simulation results depend on the modeled network, machine attributes, configured parameters, and stochastic propagation behavior.

The project distinguishes between preventive protection and in-incident containment.

Some advanced capabilities, such as combined protection strategies, cumulative service downtime, and time-to-containment analysis, are outside the current implemented scope.

---

## 10. Academic Context

**Project:** Mini-Projet P2 — Virus Zéro  
**Subject:** Computer Security  
**Purpose:** Simulation of a computer virus epidemic and evaluation of containment decisions.

The application is developed to explore how network structure, machine characteristics, propagation, and containment decisions influence the outcome of a cybersecurity incident.

---

*Virus Zéro — Simulate. Analyze. Contain.*