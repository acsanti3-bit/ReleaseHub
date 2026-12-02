import {
  lazy,
  Suspense,
} from "react";

import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import ProtectedRoute from "./ProtectedRoute";


const Dashboard =
  lazy(
    () =>
      import(
        "../pages/Dashboard/Dashboard"
      )
  );


const TvDashboard =
  lazy(
    () =>
      import(
        "../pages/TvDashboard/TvDashboard"
      )
  );


const Settings =
  lazy(
    () =>
      import(
        "../pages/Settings/Settings"
      )
  );


const Compatibility =
  lazy(
    () =>
      import(
        "../pages/Compatibility/Compatibility"
      )
  );


const ClientVersions =
  lazy(
    () =>
      import(
        "../pages/ClientVersions/ClientVersions"
      )
  );


const Isa =
  lazy(
    () =>
      import(
        "../pages/Isa/Isa"
      )
  );


const ReleaseEnvironments =
  lazy(
    () =>
      import(
        "../pages/ReleaseEnvironments/ReleaseEnvironments"
      )
  );


const TimeManagement =
  lazy(
    () =>
      import(
        "../pages/TimeManagement/TimeManagement"
      )
  );


const Login =
  lazy(
    () =>
      import(
        "../pages/Login/Login"
      )
  );


function AppRoutes() {

  return (

    <BrowserRouter>

      <Suspense
        fallback={
          <div
            style={{
              minHeight: "100vh",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily:
                "Arial, sans-serif",
              color: "#667085",
              fontSize: "14px",
            }}
          >
            Carregando...
          </div>
        }
      >

        <Routes>

          <Route
            path="/login"
            element={
              <Login />
            }
          />


          <Route
            path="/tv"
            element={

              <ProtectedRoute>

                <TvDashboard />

              </ProtectedRoute>

            }
          />


          <Route
            path="/"
            element={

              <ProtectedRoute>

                <Dashboard />

              </ProtectedRoute>

            }
          />


          <Route
            path="/compatibility"
            element={

              <ProtectedRoute>

                <Compatibility />

              </ProtectedRoute>

            }
          />


          <Route
            path="/client-versions"
            element={

              <ProtectedRoute>

                <ClientVersions />

              </ProtectedRoute>

            }
          />


          <Route
            path="/intellistock"
            element={

              <ProtectedRoute>

                <Isa />

              </ProtectedRoute>

            }
          />


          <Route
            path="/isa"
            element={
              <Navigate
                to="/intellistock"
                replace
              />
            }
          />


          <Route
            path="/environments"
            element={

              <ProtectedRoute
                requiredRoles={[
                  "admin",
                  "qualidade",
                  "gestor",
                ]}
              >

                <ReleaseEnvironments />

              </ProtectedRoute>

            }
          />


          <Route
            path="/gestao-horas"
            element={

              <ProtectedRoute
                requiredRoles={[
                  "admin",
                  "gestor",
                ]}
              >

                <TimeManagement />

              </ProtectedRoute>

            }
          />


          <Route
            path="/settings"
            element={

              <ProtectedRoute
                requiredRoles={[
                  "admin",
                  "qualidade",
                  "gestor",
                ]}
              >

                <Settings />

              </ProtectedRoute>

            }
          />

        </Routes>

      </Suspense>

    </BrowserRouter>

  );

}


export default AppRoutes;