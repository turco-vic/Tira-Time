import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource-variable/inter/index.css";
import "./styles/global.css";
import { Analytics } from "@vercel/analytics/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { analyticsUrl } from "./app/analyticsUrl";
import { GroupLayout, Home, RequireUser } from "./app/GroupLayout";
import { startUpdates, UpdateOnNavigate } from "./app/updates";
import { AttendanceScreen } from "./features/games/AttendanceScreen";
import { ConfigureGame } from "./features/games/ConfigureScreen";
import { EditDetails, NewGame } from "./features/games/DetailsScreen";
import { GameLayout } from "./features/games/GameLayout";
import { GamesScreen } from "./features/games/GamesScreen";
import { GroupScreen } from "./features/groups/GroupScreen";
import { NewGroupScreen } from "./features/groups/NewGroupScreen";
import { MarkerScreen } from "./features/marker/MarkerScreen";
import { EditPlayer, NewPlayer, NewPlayerForGame } from "./features/players/PlayerForm";
import { PlayersScreen } from "./features/players/PlayersScreen";
import { PublicScreen } from "./features/public/PublicScreen";
import { ForgotPasswordScreen, NewPasswordScreen } from "./features/session/PasswordResetScreens";
import { SignInScreen, SignUpScreen } from "./features/session/SignInScreen";
import { ShareScreen } from "./features/share/ShareScreen";
import { TeamsScreen } from "./features/teams/TeamsScreen";

startUpdates();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <UpdateOnNavigate />
      <Routes>
        <Route path="/entrar" element={<SignInScreen />} />
        <Route path="/criar-conta" element={<SignUpScreen />} />
        <Route path="/esqueci-senha" element={<ForgotPasswordScreen />} />
        <Route path="/nova-senha" element={<NewPasswordScreen />} />
        <Route path="/j/:slug" element={<PublicScreen />} />
        {/* Debaixo de /j para um app já instalado buscar a página na rede, e não na cópia antiga. */}
        <Route path="/j/marcar/:token" element={<MarkerScreen />} />
        <Route element={<RequireUser />}>
          <Route path="/" element={<Home />} />
          <Route path="/grupos/novo" element={<NewGroupScreen />} />
          <Route path="/g/:groupId" element={<GroupLayout />}>
            <Route path="jogadores" element={<PlayersScreen />} />
            <Route path="jogadores/novo" element={<NewPlayer />} />
            <Route path="jogadores/:playerId" element={<EditPlayer />} />
            <Route path="grupo" element={<GroupScreen />} />
            <Route path="jogos" element={<GamesScreen />} />
            <Route path="jogos/novo" element={<NewGame />} />
            <Route path="jogos/:gameId" element={<GameLayout />}>
              <Route path="dados" element={<EditDetails />} />
              <Route path="presenca" element={<AttendanceScreen />} />
              <Route path="presenca/novo-jogador" element={<NewPlayerForGame />} />
              <Route path="configurar" element={<ConfigureGame />} />
              <Route path="times" element={<TeamsScreen />} />
              <Route path="imagem" element={<ShareScreen />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    <Analytics beforeSend={(event) => ({ ...event, url: analyticsUrl(event.url) })} />
  </StrictMode>,
);
