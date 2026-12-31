const milestoneData = [
  {
    id: "m1", title: "Foundations & Baseline",
    objective: "Develop the mathematical, theoretical and computational foundations needed to understand numerical solutions of ordinary differential equations.",
    subtasks: [
      ["Mathematical foundations", [
        "Review sets, real numbers, intervals and inequalities.", "Understand functions, domains, ranges and graphs.", "Study limits and continuity.",
        "Understand sequences and convergence.", "Review differentiation and differentiation rules.", "Study definite and indefinite integration.",
        "Understand the Fundamental Theorem of Calculus.", "Practise Taylor polynomials and Taylor series.", "Understand Taylor's theorem and remainder terms."
      ]],
      ["Linear algebra and differential equations", [
        "Review vectors and matrices.", "Understand matrix operations and linear systems.", "Study eigenvalues and eigenvectors.",
        "Understand first-order ordinary differential equations.", "Study initial-value problems (IVPs).", "Understand existence and uniqueness of solutions.",
        "Study separable and linear first-order ODEs.", "Understand systems of first-order ODEs."
      ]],
      ["Introduction to numerical mathematics", [
        "Understand exact solutions versus approximate solutions.", "Study truncation and round-off errors.", "Understand absolute and relative errors.",
        "Study significant digits and numerical precision.", "Understand the concept of consistency.", "Learn the basic idea of numerical convergence.",
        "Understand why numerical methods are necessary for ODEs."
      ]],
      ["Computational preparation and baseline", [
        "Review Python fundamentals.", "Practise NumPy arrays and mathematical operations.", "Learn plotting using Matplotlib.",
        "Understand numerical evaluation of functions.", "Learn how to organise reproducible computational experiments.",
        "Implement a simple numerical approximation independently.", "Select initial test differential equations with known exact solutions.",
        "Establish a baseline for comparing numerical approximations with exact solutions."
      ]]
    ]
  },
  {
    id: "m2", title: "First-order Explicit Methods",
    objective: "Understand and implement major explicit numerical methods for first-order ODEs.",
    subtasks: [
      ["Initial-value problem formulation", [
        "Write an IVP in standard form y'=f(t,y), y(t₀)=y₀.", "Understand the role of the initial condition.",
        "Understand the step size h.", "Derive the basic idea of discretising the independent variable.", "Understand numerical approximations yₙ."
      ]],
      ["Forward Euler method", [
        "Derive Forward Euler using Taylor expansion.", "Derive its numerical update formula.", "Understand its geometrical interpretation.",
        "Implement Forward Euler in Python.", "Test it on equations with known exact solutions.", "Investigate the effect of changing step size.",
        "Calculate numerical errors at selected points."
      ]],
      ["Heun's method", [
        "Understand the predictor-corrector idea.", "Derive the Heun update formula.",
        "Understand its relationship to the trapezoidal approximation.", "Implement Heun's method in Python.",
        "Compare Heun's method with Forward Euler.", "Investigate its behaviour for different step sizes."
      ]],
      ["Classical fourth-order Runge–Kutta", [
        "Understand the motivation for higher-order methods.", "Study the four Runge–Kutta stages.",
        "Derive or follow the derivation of the RK4 formula.", "Understand the role of the weights and stage evaluations.",
        "Implement classical RK4 in Python.", "Test RK4 on selected IVPs.", "Compare Euler, Heun and RK4 numerically."
      ]],
      ["Error and convergence analysis", [
        "Understand local truncation error (LTE).", "Understand global truncation error (GTE).",
        "Study the expected order of Euler, Heun and RK4.", "Understand how local error accumulates globally.",
        "Perform step-size refinement experiments.", "Estimate observed convergence order.", "Produce error-versus-step-size plots."
      ]]
    ]
  },
  {
    id: "m3", title: "Linear Stability Analysis",
    objective: "Understand why a numerical method can be accurate in one situation but unstable in another.",
    subtasks: [
      ["Foundations of stability", [
        "Understand the difference between accuracy and stability.", "Study the concept of perturbations in numerical solutions.",
        "Understand propagation of numerical errors.", "Learn why stability is important in long computations."
      ]],
      ["Dahlquist test equation", [
        "Study the test equation y'=λy.", "Understand the exact solution.", "Analyse the behaviour for different values of λ.",
        "Understand the role of the product hλ.", "Apply Forward Euler to the test equation.", "Derive its amplification factor."
      ]],
      ["Stability functions", [
        "Understand the concept of an amplification factor.", "Derive stability functions for Forward Euler.",
        "Derive stability functions for Heun's method.", "Derive stability functions for classical RK4.",
        "Understand the condition |R(z)|≤1.", "Analyse the stability condition for real negative z."
      ]],
      ["Absolute stability regions", [
        "Define the absolute stability region.", "Understand the complex plane representation.",
        "Plot the Forward Euler stability region.", "Plot the Heun stability region.", "Plot the RK4 stability region.",
        "Compare their stability properties.", "Investigate the relationship between step size and stability."
      ]],
      ["Stability experiments", [
        "Construct numerical examples demonstrating stable behaviour.", "Construct examples demonstrating unstable behaviour.",
        "Compare theoretical stability predictions with computations.", "Investigate cases where a method is stable but inaccurate.",
        "Document stability plots and observations."
      ]]
    ]
  },
  {
    id: "m4", title: "Stiffness & Implicit Methods",
    objective: "Understand stiff differential equations and why implicit methods are useful.",
    subtasks: [
      ["Understanding stiffness", [
        "Understand rapidly decaying solution components.", "Study equations with widely separated time scales.",
        "Understand the concept of stiffness.", "Investigate why explicit methods may require very small steps.",
        "Study representative stiff test problems."
      ]],
      ["Backward Euler method", [
        "Understand the difference between explicit and implicit methods.", "Derive the Backward Euler formula.",
        "Apply it to the Dahlquist test equation.", "Derive its stability function.", "Analyse its absolute stability region.",
        "Understand A-stability.", "Implement Backward Euler in Python.", "Handle the implicit equation numerically for selected problems."
      ]],
      ["Implicit trapezoidal method", [
        "Derive the implicit trapezoidal formula.", "Apply it to the test equation.", "Derive its stability function.",
        "Analyse its absolute stability region.", "Investigate its A-stability.", "Implement the method in Python.",
        "Compare it with Backward Euler."
      ]],
      ["Comparative stability analysis", [
        "Compare Forward Euler and Backward Euler.", "Compare explicit and implicit stability regions.",
        "Investigate stiff and non-stiff examples.", "Compare accuracy under different step sizes.",
        "Compare computational effort.", "Document the advantages and limitations of implicit methods."
      ]]
    ]
  },
  {
    id: "m5", title: "Efficiency & Adaptive Methods",
    objective: "Study how numerical methods balance accuracy, stability and computational cost.",
    subtasks: [
      ["Measuring computational efficiency", [
        "Understand computational cost in numerical ODE solving.", "Count function evaluations for selected methods.",
        "Understand the relationship between step size and computational work.", "Compare computational time carefully.",
        "Understand accuracy-versus-cost comparisons."
      ]],
      ["Adaptive step-size methods", [
        "Understand why fixed step sizes may be inefficient.", "Study the concept of local error estimation.",
        "Understand tolerance parameters.", "Study absolute and relative tolerances.", "Understand step acceptance and rejection.",
        "Study basic step-size adjustment strategies."
      ]],
      ["Embedded Runge–Kutta methods", [
        "Understand the concept of embedded Runge–Kutta pairs.", "Study how two approximations can estimate local error.",
        "Understand the Dormand–Prince method.", "Study the relationship between RK45 and adaptive step sizes.",
        "Understand the role of error tolerances.", "Examine how adaptive methods select step sizes."
      ]],
      ["Adaptive method implementation", [
        "Implement a basic adaptive step-size strategy.", "Test it on selected non-stiff problems.",
        "Investigate the effect of changing tolerances.", "Record accepted and rejected steps.",
        "Plot adaptive step-size behaviour.", "Compare fixed-step and adaptive methods."
      ]],
      ["Work-precision analysis", [
        "Understand work-precision diagrams.", "Select representative test problems.", "Measure error for each method.",
        "Measure computational work.", "Construct work-precision diagrams.", "Compare explicit, implicit and adaptive methods.",
        "Analyse the trade-offs between accuracy, stability and efficiency."
      ]]
    ]
  },
  {
    id: "m6", title: "Synthesis & Research Report",
    objective: "Combine mathematical analysis and computational experiments into a coherent research report.",
    subtasks: [
      ["Consolidation of mathematical theory", [
        "Review the mathematical foundations used in the project.", "Consolidate the derivations of Euler, Heun and RK4.",
        "Consolidate local and global error analysis.", "Consolidate stability functions and stability regions.",
        "Consolidate stiffness and implicit method analysis.", "Consolidate adaptive methods and efficiency analysis."
      ]],
      ["Computational experiments", [
        "Finalise the test problem collection.", "Verify the numerical implementations.", "Organise experimental datasets.",
        "Generate final error plots.", "Generate final stability plots.", "Generate final work-precision diagrams.",
        "Check reproducibility of the experiments."
      ]],
      ["Research interpretation", [
        "Interpret the accuracy results.", "Interpret the stability results.", "Interpret the stiffness experiments.",
        "Interpret the efficiency results.", "Compare theoretical predictions with computational observations.",
        "Identify limitations of the study.", "Formulate the principal conclusions."
      ]],
      ["Academic report writing", [
        "Write the abstract.", "Write the introduction and motivation.", "Define the research objectives and scope.",
        "Write the mathematical preliminaries.", "Present the numerical methods and derivations.",
        "Explain the stability and convergence analysis.", "Present the computational methodology.",
        "Present the results and discussion.", "Write the conclusion and possible future directions.",
        "Prepare references and bibliography.", "Format mathematical equations, figures and tables.", "Proofread the complete report."
      ]],
      ["Final research preparation", [
        "Verify all mathematical derivations.", "Check code and experimental reproducibility.", "Verify citations and references.",
        "Check consistency between figures and written analysis.", "Prepare a concise research presentation.",
        "Prepare to explain the key mathematical results independently."
      ]]
    ]
  }
];

export const ROADMAP = milestoneData.map((milestone, milestoneIndex) => ({
  ...milestone,
  order: milestoneIndex + 1,
  subtasks: milestone.subtasks.map(([title, tasks], subtaskIndex) => ({
    id: `${milestone.id}-s${subtaskIndex + 1}`,
    title,
    tasks: tasks.map((label, taskIndex) => ({
      id: `${milestone.id}-s${subtaskIndex + 1}-t${taskIndex + 1}`,
      label
    }))
  }))
}));

export const TASKS = ROADMAP.flatMap(milestone =>
  milestone.subtasks.flatMap(subtask =>
    subtask.tasks.map(task => ({ ...task, milestoneId: milestone.id, subtaskId: subtask.id }))
  )
);
