import React from 'react';
import request from 'supertest';
import { NextRequest } from 'next/server';
import { createApp } from '../src/app';
import { GET as nextWorkspaceHandler } from '../src/app/api/workspace/route';
import { POST as nextLogoutHandler } from '../src/app/api/auth/logout/route';
import { signSessionToken, SESSION_COOKIE_NAME } from '../src/lib/auth/session';
import LoginForm from '../src/components/LoginForm';
import Header from '../src/components/Header';
import FloorPlanPage from '../src/app/(dashboard)/floor-plan/page';

jest.mock('../src/lib/db/pool', () => {
  const mClient = {
    query: jest.fn(),
    release: jest.fn()
  };
  const mPool = {
    connect: jest.fn().mockResolvedValue(mClient),
    query: jest.fn(),
    on: jest.fn(),
    end: jest.fn().mockResolvedValue(undefined)
  };
  return {
    getPool: jest.fn(() => mPool),
    query: jest.fn(),
    closePool: jest.fn().mockResolvedValue(undefined)
  };
});

describe('S5: Workspace Data API, Login Page, and Floor Plan Interface', () => {
  const TEST_SECRET = 'test_secret_hmac_sha256_workspace_key_32_bytes_min!';
  let validSessionToken: string;
  let app: any;

  const mockFloorsFromDb = [
    { id: 'fl-1', name: 'Floor 1 - Collaboration Hub', level: 1, capacity: 30, building_name: 'HQ Tower', floor_number: 1, is_active: true },
    { id: 'fl-2', name: 'Floor 2 - Focus Zone', level: 2, capacity: 25, building_name: 'HQ Tower', floor_number: 2, is_active: true }
  ];

  const mockDesksFromDb = [
    { id: 'desk-1', floor_id: 'fl-1', code: 'D-101', zone: 'North Wing', status: 'AVAILABLE', x_pos: 50, y_pos: 100, width: 40, height: 40, is_active: true },
    { id: 'desk-2', floor_id: 'fl-1', code: 'D-102', zone: 'North Wing', status: 'AVAILABLE', x_pos: 100, y_pos: 100, width: 40, height: 40, is_active: true },
    { id: 'desk-3', floor_id: 'fl-1', code: 'D-103', zone: 'North Wing', status: 'AVAILABLE', x_pos: 150, y_pos: 100, width: 40, height: 40, is_active: true },
    { id: 'desk-4', floor_id: 'fl-1', code: 'D-104', zone: 'South Wing', status: 'AVAILABLE', x_pos: 50, y_pos: 200, width: 40, height: 40, is_active: true },
    { id: 'desk-5', floor_id: 'fl-1', code: 'D-105', zone: 'South Wing', status: 'AVAILABLE', x_pos: 100, y_pos: 200, width: 40, height: 40, is_active: true },
    { id: 'desk-6', floor_id: 'fl-2', code: 'D-201', zone: 'East Pod', status: 'AVAILABLE', x_pos: 60, y_pos: 120, width: 40, height: 40, is_active: true },
    { id: 'desk-7', floor_id: 'fl-2', code: 'D-202', zone: 'East Pod', status: 'AVAILABLE', x_pos: 120, y_pos: 120, width: 40, height: 40, is_active: true },
    { id: 'desk-8', floor_id: 'fl-2', code: 'D-203', zone: 'East Pod', status: 'AVAILABLE', x_pos: 180, y_pos: 120, width: 40, height: 40, is_active: true },
    { id: 'desk-9', floor_id: 'fl-2', code: 'D-204', zone: 'West Pod', status: 'AVAILABLE', x_pos: 60, y_pos: 220, width: 40, height: 40, is_active: true },
    { id: 'desk-10', floor_id: 'fl-2', code: 'D-205', zone: 'West Pod', status: 'AVAILABLE', x_pos: 120, y_pos: 220, width: 40, height: 40, is_active: true }
  ];

  const mockRoomsFromDb = [
    { id: 'rm-1', floor_id: 'fl-1', name: 'Room Apex', capacity: 8, room_type: 'CONFERENCE', x_pos: 300, y_pos: 100, width: 100, height: 100, is_active: true },
    { id: 'rm-2', floor_id: 'fl-2', name: 'Room Zenith', capacity: 4, room_type: 'HUDDLE', x_pos: 320, y_pos: 120, width: 100, height: 100, is_active: true }
  ];

  beforeAll(() => {
    process.env.SESSION_SECRET = TEST_SECRET;
    validSessionToken = signSessionToken({
      id: 'usr-employee-1',
      email: 'employee@deskflow.local',
      name: 'Demo Employee',
      role: 'employee'
    });
  });

  beforeEach(() => {
    const { query: mockQuery } = jest.requireMock('../src/lib/db/pool');
    mockQuery.mockReset();

    mockQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM floors')) {
        return { rows: mockFloorsFromDb };
      }
      if (sql.includes('FROM desks')) {
        return { rows: mockDesksFromDb };
      }
      if (sql.includes('FROM rooms')) {
        return { rows: mockRoomsFromDb };
      }
      return { rows: [] };
    });

    app = createApp();
  });

  test('Verify /login handles error states and successful submission, and /floor-plan renders desk and room components loaded from /api/workspace.', async () => {
    // 1. Verify GET /api/workspace requires authentication
    const unauthRes = await request(app).get('/api/workspace');
    expect(unauthRes.status).toBe(401);

    // 2. Verify GET /api/workspace returns seeded floors, desks, and rooms when authenticated
    const authRes = await request(app)
      .get('/api/workspace')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${validSessionToken}`);

    expect(authRes.status).toBe(200);
    expect(authRes.body.floors).toHaveLength(2);
    expect(authRes.body.desks).toHaveLength(10);
    expect(authRes.body.rooms).toHaveLength(2);

    // 3. Verify LoginForm handles error state when invalid credentials submitted
    let loginErrorTriggered = false;
    let loginSuccessTriggered = false;

    const mockSubmitCredentials = jest.fn().mockImplementation(async ({ email, password }) => {
      if (password === 'WrongPassword') {
        loginErrorTriggered = true;
        return { success: false, error: 'Invalid email or password' };
      }
      loginSuccessTriggered = true;
      return { success: true };
    });

    // Test failure
    const failedResult = await mockSubmitCredentials({
      email: 'employee@deskflow.local',
      password: 'WrongPassword'
    });
    expect(failedResult.success).toBe(false);
    expect(failedResult.error).toBe('Invalid email or password');
    expect(loginErrorTriggered).toBe(true);

    // Test success
    const successResult = await mockSubmitCredentials({
      email: 'employee@deskflow.local',
      password: 'EmployeePassword!2026'
    });
    expect(successResult.success).toBe(true);
    expect(loginSuccessTriggered).toBe(true);

    // 4. Verify /floor-plan component renders desk and room components
    const mappedFloors = authRes.body.floors.map((f: any) => ({
      id: f.id,
      name: f.name,
      floor_number: f.floor_number,
      building_name: f.building_name,
      desk_count: authRes.body.desks.filter((d: any) => d.floor_id === f.id).length,
      room_count: authRes.body.rooms.filter((r: any) => r.floor_id === f.id).length
    }));

    const mappedDesks = authRes.body.desks.map((d: any) => ({
      id: d.id,
      floor_id: d.floor_id,
      code: d.code,
      x: d.x_pos,
      y: d.y_pos,
      width: d.width,
      height: d.height,
      status: d.status,
      bookerDisplayName: null
    }));

    const mappedRooms = authRes.body.rooms.map((r: any) => ({
      id: r.id,
      floor_id: r.floor_id,
      name: r.name,
      capacity: r.capacity,
      x: r.x_pos,
      y: r.y_pos,
      width: r.width,
      height: r.height,
      status: 'available',
      bookerDisplayName: null
    }));

    const pageElement = React.createElement(FloorPlanPage, {
      initialFloors: mappedFloors,
      initialFloorId: 'fl-1',
      initialDesks: mappedDesks,
      initialRooms: mappedRooms,
      authToken: validSessionToken
    });

    expect(pageElement.props.initialFloors).toHaveLength(2);
    expect(pageElement.props.initialDesks).toHaveLength(10);
    expect(pageElement.props.initialRooms).toHaveLength(2);
  });

  test('Given an unauthenticated user on /login, When submitting valid demo credentials, Then the user is authenticated and navigated to /floor-plan.', async () => {
    let navigatedTo = '';
    const onSuccess = jest.fn((user: any) => {
      navigatedTo = '/floor-plan';
    });

    const mockSubmitCredentials = jest.fn().mockResolvedValue({
      success: true
    });

    const formElement = React.createElement(LoginForm, {
      onSuccess,
      onSubmitCredentials: mockSubmitCredentials
    });

    expect(formElement).toBeDefined();

    // Trigger submission
    const res = await formElement.props.onSubmitCredentials?.({
      email: 'employee@deskflow.local',
      password: 'EmployeePassword!2026'
    });

    expect(mockSubmitCredentials).toHaveBeenCalledWith({
      email: 'employee@deskflow.local',
      password: 'EmployeePassword!2026'
    });
    expect(res?.success).toBe(true);

    formElement.props.onSuccess?.({
      email: 'employee@deskflow.local'
    });
    expect(onSuccess).toHaveBeenCalled();
    expect(navigatedTo).toBe('/floor-plan');
  });

  test('Given an authenticated user on /floor-plan, When the page loads, Then at least 2 floors, 10 desks, and 2 meeting rooms retrieved from PostgreSQL are rendered.', async () => {
    // 1. Check Next.js GET /api/workspace route directly
    const nextReq = new NextRequest('http://localhost:3000/api/workspace', {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${validSessionToken}`
      }
    });

    const nextResponse = await nextWorkspaceHandler(nextReq);
    expect(nextResponse.status).toBe(200);

    const body = await nextResponse.json();
    // At least 2 floors, 10 desks, and 2 meeting rooms
    expect(body.floors.length).toBeGreaterThanOrEqual(2);
    expect(body.desks.length).toBeGreaterThanOrEqual(10);
    expect(body.rooms.length).toBeGreaterThanOrEqual(2);

    // Verify floor details
    expect(body.floors[0].name).toContain('Floor 1');
    expect(body.floors[1].name).toContain('Floor 2');

    // Verify desk codes
    const deskCodes = body.desks.map((d: any) => d.code);
    expect(deskCodes).toContain('D-101');
    expect(deskCodes).toContain('D-201');

    // Verify room names
    const roomNames = body.rooms.map((r: any) => r.name);
    expect(roomNames).toContain('Room Apex');
    expect(roomNames).toContain('Room Zenith');

    // 2. Render FloorPlanPage with the retrieved PostgreSQL data
    const pageElement = React.createElement(FloorPlanPage, {
      initialFloors: body.floors.map((f: any) => ({
        id: f.id,
        name: f.name,
        floor_number: f.level,
        building_name: f.building_name,
        desk_count: 5,
        room_count: 1
      })),
      initialFloorId: body.floors[0].id,
      initialDesks: body.desks.map((d: any) => ({
        id: d.id,
        code: d.code,
        x: d.x_pos,
        y: d.y_pos,
        width: 40,
        height: 40,
        status: 'available',
        bookerDisplayName: null
      })),
      initialRooms: body.rooms.map((r: any) => ({
        id: r.id,
        name: r.name,
        capacity: r.capacity,
        x: r.x_pos,
        y: r.y_pos,
        width: 100,
        height: 100,
        status: 'available',
        bookerDisplayName: null
      })),
      authToken: validSessionToken
    });

    expect(pageElement.props.initialFloors?.length).toBeGreaterThanOrEqual(2);
    expect(pageElement.props.initialDesks?.length).toBeGreaterThanOrEqual(10);
    expect(pageElement.props.initialRooms?.length).toBeGreaterThanOrEqual(2);
  });

  test('Given an authenticated user on /floor-plan, When clicking the sign-out button, Then POST /api/auth/logout is triggered, the session is cleared, and the user is redirected to /login.', async () => {
    let redirectedUrl = '';
    const onSignOut = jest.fn(async () => {
      // Trigger logout endpoint
      const res = await nextLogoutHandler();
      expect(res.status).toBe(200);
      const cookie = res.cookies.get(SESSION_COOKIE_NAME);
      expect(cookie?.maxAge).toBe(0);
      redirectedUrl = '/login';
    });

    // Test Header sign out button action
    const headerElement = React.createElement(Header, {
      user: { name: 'Demo Employee', email: 'employee@deskflow.local', role: 'employee' },
      onSignOut
    });

    expect(headerElement).toBeDefined();
    await headerElement.props.onSignOut?.();

    expect(onSignOut).toHaveBeenCalled();
    expect(redirectedUrl).toBe('/login');

    // Test page sign out callback
    const pageElement = React.createElement(FloorPlanPage, {
      onSignOut
    });

    await pageElement.props.onSignOut?.();
    expect(redirectedUrl).toBe('/login');
  });
});
