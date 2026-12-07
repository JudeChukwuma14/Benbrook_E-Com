/**
 * @openapi
 * /api/v1/dashboard/admin/stats:
 *   get:
 *     tags:
 *       - Admin Dashboard
 *     operationId: getAdminDashboardStats
 *     summary: Fetch aggregated admin platform statistics and recent orders
 *     description: |
 *       Computes and returns high-level KPI metrics across users, products, and orders for the admin dashboard.
 *
 *       ### Access & Permissions
 *       - **Authentication**: Required (`Authorization: Bearer <accessToken>`).
 *       - **Role Required**: `admin` (enforced inside controller: `req.user.role !== "admin"` -> `403 Admin access required`).
 *
 *       ### Business Logic & Calculations
 *       - `totalUsers`: `User.countDocuments()` across all user accounts (verified and unverified).
 *       - `totalProducts`: `Product.countDocuments()`.
 *       - `totalOrders`: `Order.countDocuments()`.
 *       - `totalRevenue`: MongoDB aggregation summing `totalAmount` strictly for orders with `status` in `["paid", "delivered"]`. Returns `0` when none match.
 *       - `orderStatusBreakdown`: Aggregation count grouped by `status`, seeded with `{ pending: 0, paid: 0, delivered: 0, failed: 0, cancelled: 0 }` and populated dynamically for any non-null status present in MongoDB.
 *       - `recentOrders`: Top 5 orders sorted by `createdAt: -1`, with `userId` populated (`userName`, `email`).
 *
 *       ### Execution Workflow
 *       1. `verifyToken` validates the Bearer JWT and attaches `req.user`.
 *       2. Controller verifies `req.user.role === "admin"` (`403` otherwise).
 *       3. Executes document counts, revenue aggregation, status breakdown aggregation, and recent-orders query.
 *       4. Returns `200 OK` with `data`.
 *
 *       ### cURL Example
 *       ```bash
 *       curl -X GET https://benbrook-e-com.onrender.com/api/v1/dashboard/admin/stats \
 *         -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"
 *       ```
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       "200":
 *         description: Aggregated dashboard metrics retrieved successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: "#/components/schemas/DashboardStatsResponse"
 *       "401":
 *         $ref: "#/components/responses/UnauthorizedTokenError"
 *       "403":
 *         $ref: "#/components/responses/ForbiddenAdminError"
 *       "429":
 *         $ref: "#/components/responses/RateLimitError"
 *       "500":
 *         $ref: "#/components/responses/InternalServerError"
 */
