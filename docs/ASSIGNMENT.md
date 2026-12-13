# Assignment: Autonomous AI Product & Engineering Agent

## 1. Problem Statement

In a fast-growing organisation, business and operations teams frequently raise issues such as:

- The dashboard is not working.
- Customers are not receiving WhatsApp messages.
- The dialer is very slow.
- We need an option to download reports.
- Collection numbers are not matching.
- We need to improve agent productivity.

Most of these requests are incomplete, lack context and require multiple conversations before engineering can act on them.

Build an AI-native platform that reduces this dependency on manual intervention from product and engineering teams.

## 2. What You Need to Build

Build a functional platform where a user can describe a problem in natural language. The platform should take responsibility for understanding the problem, gathering context, deciding the appropriate resolution path and following it through to closure.

### A. Intelligent Requirement Gathering

The AI should:

- Understand the user's intent.
- Identify missing information.
- Ask relevant, contextual follow-up questions.
- Challenge assumptions and ambiguous statements.
- Remember previous responses.
- Avoid asking redundant questions.
- Determine when sufficient information has been collected.

The conversation should not follow a predefined questionnaire.

### B. Intelligent Classification

The platform should independently determine whether the request is:

- A bug
- A new feature requirement
- An enhancement to an existing feature
- A configuration or operational issue
- A duplicate request

The AI should explain its classification and be capable of revisiting its decision when new information becomes available.

### C. Autonomous Bug Resolution

If the request is identified as a bug, the platform should attempt to investigate and resolve it before assigning it to an engineer.

It should be capable of:

- Understanding the expected versus actual behaviour.
- Collecting relevant technical and business context.
- Reproducing the issue wherever possible.
- Investigating application logs, APIs, database records and source code through authorised integrations.
- Identifying potential root causes.
- Proposing and, where permitted, implementing a fix.
- Running relevant tests to validate the resolution.
- Creating a pull request for human review.
- Escalating unresolved issues with complete investigation details.

The AI must not make unauthorised production changes. Creating a ticket should not be the default outcome when the problem can be resolved independently.

### D. Autonomous Product Requirement Management

If the request is identified as a product requirement, the AI should behave like a product manager.

It should:

- Understand the underlying business problem.
- Identify the affected users.
- Challenge the proposed solution.
- Understand business impact and expected outcomes.
- Identify existing capabilities and dependencies.
- Explore alternative solutions.
- Identify edge cases and unanswered questions.
- Generate a structured, implementation-ready PRD.
- Define acceptance criteria and measurable success metrics.
- Obtain stakeholder approval.
- Create actionable engineering tickets.

The PRD should evolve as new information becomes available, without losing previously agreed decisions.

### E. Ownership and Follow-ups

The responsibility of the AI should not end after creating a ticket or PRD.

The platform should:

- Track ticket status.
- Identify blockers and dependencies.
- Follow up with relevant stakeholders.
- Request missing information.
- Track pending approvals.
- Communicate progress to the original requester.
- Validate whether the delivered solution addresses the original problem.
- Reopen issues when resolution is unsuccessful.
- Maintain an auditable history of decisions and actions.

### F. Knowledge and Continuous Learning

The platform should use historical information to improve future decisions. Consider how the system will handle:

- Previously resolved bugs.
- Existing product documentation.
- Historical PRDs.
- Duplicate or recurring issues.
- Organisation-specific business rules.
- Incorrect AI decisions and human feedback.
- Conflicting or outdated information.

## 3. Technical Expectations

You are free to choose your technology stack, AI models and architecture. However, your solution should demonstrate:

- Context management across multiple conversations.
- Dynamic decision-making rather than hardcoded workflows.
- Tool calling and autonomous task execution.
- Persistent memory and workflow state.
- Human-in-the-loop mechanisms.
- Role-based access control.
- Observability and auditability.
- Failure handling and recovery.
- AI evaluation and quality measurement.
- Awareness of latency and cost.

We are interested in how you solve the problem, not how many frameworks you use.

## 4. Mandatory Demonstration Scenarios

### Scenario 1: Ambiguous Bug

A user reports: "The collection dashboard is showing incorrect numbers."

Demonstrate how the system investigates the issue, gathers evidence and determines the appropriate next action.

### Scenario 2: Ambiguous Requirement

A user reports: "We need AI to improve agent productivity."

Demonstrate how the system converts this statement into an actionable product requirement without making unsupported assumptions.

### Scenario 3: Incorrect Initial Classification

A user reports: "The system is not allowing agents to call customers after 7 PM. Please fix this."

The system should investigate whether this is a bug, an intentional compliance restriction or a configuration issue.

### Scenario 4: Conflicting Information

Two stakeholders provide contradictory requirements for the same feature.

Demonstrate how the platform handles the conflict without silently overwriting previously agreed requirements.

### Scenario 5: Failed Autonomous Resolution

The AI proposes a bug fix, but the test cases fail.

Demonstrate how the platform recovers, revisits its assumptions and escalates when necessary.

## 5. Deliverables

- A working, deployable application.
- Complete source code with meaningful commit history.
- Architecture and design documentation.
- A sample application or sandbox for demonstrating bug investigation and resolution.
- AI evaluation framework with test cases and results.
- Setup instructions.
- A short demonstration video.
- Documentation of known limitations and unresolved problems.

## 6. Use of AI During the Assignment

You are encouraged to use AI tools to build the solution. However, using AI is not a substitute for understanding the problem or owning the implementation.

During the evaluation:

- You will be asked to explain architectural decisions and trade-offs.
- You will receive previously unseen problem statements.
- We may introduce contradictory or incomplete information.
- We may deliberately introduce failures into the system.
- You will be asked to modify a core workflow during the live discussion.
- You must explain how you evaluate whether the AI is making the right decisions.
- You must demonstrate how the system behaves when the AI produces an incorrect response.

Maintain a decision log covering the approaches you considered, rejected and implemented, along with your reasoning.

A polished interface, generated documentation or a successful scripted demonstration alone will not be sufficient.

## 7. Submission Timeline

7 calendar days.

Prioritise a working end-to-end solution over feature completeness. Clearly communicate what you have implemented, what you have not implemented and why.

## 8. What We Are Looking For

We are not looking for someone who can simply integrate an LLM with a frontend. We are looking for someone who can think from first principles, solve ambiguous problems, build reliable AI systems and take ownership of outcomes.
