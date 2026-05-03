# AgriSmart UML Diagrams

## Use Case Diagram

```mermaid
flowchart LR
  user([User])

  subgraph system[AgriSmart Mobile App]
    uc1((Register account))
    uc2((Log in))
    uc3((Reset forgotten password))
    uc4((Change app language<br/>Arabic/French))
    uc5((Capture plant photo))
    uc6((Select plant photo<br/>from gallery))
    uc7((Start AI diagnosis))
    uc8((View diagnosis result))
    uc9((Save diagnosis to history))
    uc10((View diagnosis history))
    uc11((Open plant care guides))
    uc12((View guide details))
    uc13((Retry diagnosis when<br/>error or timeout))
    uc14((Log out))
  end

  user --- uc1
  user --- uc2
  user --- uc3
  user --- uc4
  user --- uc5
  user --- uc6
  user --- uc7
  user --- uc8
  user --- uc9
  user --- uc10
  user --- uc11
  user --- uc12
  user --- uc13
  user --- uc14
```

## Sequence Diagram (Diagnosis Flow)

```mermaid
sequenceDiagram
  actor User
  participant App as AgriSmart Mobile App
  participant API as Backend API
  participant AI as AI Model

  User->>App: Log in (credentials)
  App->>API: Authenticate user
  API-->>App: Auth token

  User->>App: Capture/select plant photo
  App->>App: Prepare image for upload
  App->>API: POST /api/ai/analyze (image + token)
  API->>AI: Run plant disease inference
  AI-->>API: Predictions + confidence
  API-->>App: Plant name + health status + care tips + ML data

  alt Analysis success
    App-->>User: Show diagnosis result
    User->>App: Save result to history
    App-->>User: History updated
  else Error/timeout/rate limit
    App-->>User: Show error and retry option
  end
```

