-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 01, 2026 at 07:28 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `vsla_db`
--

CREATE DATABASE IF NOT EXISTS `vsla_db`;
USE `vsla_db`;

-- --------------------------------------------------------

--
-- Table structure for table `cycles`
--

CREATE TABLE `cycles` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `number` int(11) NOT NULL,
  `status` enum('open','closing','closed') NOT NULL DEFAULT 'open',
  `started_at` datetime NOT NULL DEFAULT current_timestamp(),
  `closed_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `feedback`
--

CREATE TABLE `feedback` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `subject` varchar(150) NOT NULL,
  `message` text NOT NULL,
  `rating` tinyint(4) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `groups`
--

CREATE TABLE `groups` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `join_code` varchar(20) NOT NULL,
  `interest_rate` double NOT NULL,
  `loan_multiplier` double NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `loans`
--

CREATE TABLE `loans` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `amount` int(11) NOT NULL,
  `months` int(11) NOT NULL,
  `interest` int(11) NOT NULL,
  `total_due` int(11) NOT NULL,
  `repaid` int(11) NOT NULL DEFAULT 0,
  `purpose` varchar(255) NOT NULL,
  `status` enum('pending','disbursing','active','repaid','rejected','settled') NOT NULL DEFAULT 'pending',
  `decided_by` int(10) UNSIGNED DEFAULT NULL,
  `decided_at` datetime DEFAULT NULL,
  `due_date` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `loan_repayments`
--

CREATE TABLE `loan_repayments` (
  `id` int(10) UNSIGNED NOT NULL,
  `loan_id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `payment_id` int(10) UNSIGNED NOT NULL,
  `transaction_id` int(10) UNSIGNED NOT NULL,
  `amount` int(11) NOT NULL,
  `balance_after` int(11) NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ;

-- --------------------------------------------------------

--
-- Table structure for table `loan_status_history`
--

CREATE TABLE `loan_status_history` (
  `id` int(10) UNSIGNED NOT NULL,
  `loan_id` int(10) UNSIGNED NOT NULL,
  `old_status` enum('pending','disbursing','active','repaid','rejected','settled') DEFAULT NULL,
  `new_status` enum('pending','disbursing','active','repaid','rejected','settled') NOT NULL,
  `changed_by` int(10) UNSIGNED DEFAULT NULL,
  `payment_id` int(10) UNSIGNED DEFAULT NULL,
  `changed_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `memberships`
--

CREATE TABLE `memberships` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `role` enum('member','admin') NOT NULL DEFAULT 'member',
  `joined_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `membership_role_changes`
--

CREATE TABLE `membership_role_changes` (
  `id` int(10) UNSIGNED NOT NULL,
  `membership_id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `old_role` enum('member','admin') NOT NULL,
  `new_role` enum('member','admin') NOT NULL,
  `changed_by` int(10) UNSIGNED NOT NULL,
  `changed_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `momo_callbacks`
--

CREATE TABLE `momo_callbacks` (
  `id` int(10) UNSIGNED NOT NULL,
  `payment_id` int(10) UNSIGNED DEFAULT NULL,
  `reference` char(36) DEFAULT NULL,
  `payload` text NOT NULL,
  `processed` tinyint(1) NOT NULL DEFAULT 0,
  `received_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payments`
--

CREATE TABLE `payments` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `actor_id` int(10) UNSIGNED DEFAULT NULL,
  `loan_id` int(10) UNSIGNED DEFAULT NULL,
  `purpose` enum('deposit','repayment','withdrawal','loan_payout','shareout') NOT NULL,
  `provider` varchar(16) NOT NULL DEFAULT 'mock',
  `direction` enum('in','out') NOT NULL,
  `amount` int(11) NOT NULL,
  `phone` varchar(20) NOT NULL,
  `reference` char(36) NOT NULL,
  `status` enum('pending','successful','failed') NOT NULL DEFAULT 'pending',
  `reason` varchar(255) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `settled_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payment_status_checks`
--

CREATE TABLE `payment_status_checks` (
  `id` int(10) UNSIGNED NOT NULL,
  `payment_id` int(10) UNSIGNED NOT NULL,
  `source` enum('poll','callback','reconciler') NOT NULL,
  `provider_status` varchar(40) DEFAULT NULL,
  `result` enum('pending','successful','failed') NOT NULL,
  `checked_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `shareouts`
--

CREATE TABLE `shareouts` (
  `id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `started_by` int(10) UNSIGNED NOT NULL,
  `total_cash` int(11) NOT NULL,
  `total_savings` int(11) NOT NULL,
  `total_interest` int(11) NOT NULL,
  `total_written_off` int(11) NOT NULL DEFAULT 0,
  `status` enum('closing','completed') NOT NULL DEFAULT 'closing',
  `started_at` datetime NOT NULL DEFAULT current_timestamp(),
  `completed_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `shareout_payouts`
--

CREATE TABLE `shareout_payouts` (
  `id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `savings` int(11) NOT NULL,
  `interest_share` int(11) NOT NULL,
  `deduction` int(11) NOT NULL,
  `written_off` int(11) NOT NULL,
  `net` int(11) NOT NULL,
  `status` enum('pending','paid','failed','skipped') NOT NULL DEFAULT 'pending',
  `payment_id` int(10) UNSIGNED DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `transactions`
--

CREATE TABLE `transactions` (
  `id` int(10) UNSIGNED NOT NULL,
  `group_id` int(10) UNSIGNED NOT NULL,
  `cycle_id` int(10) UNSIGNED NOT NULL,
  `user_id` int(10) UNSIGNED NOT NULL,
  `loan_id` int(10) UNSIGNED DEFAULT NULL,
  `type` enum('deposit','withdrawal','loan_disbursement','loan_repayment','shareout','loan_settlement') NOT NULL,
  `amount` int(11) NOT NULL,
  `method` varchar(30) NOT NULL DEFAULT 'mobile_money',
  `phone` varchar(20) DEFAULT NULL,
  `reference` varchar(64) NOT NULL,
  `note` varchar(255) DEFAULT NULL,
  `prev_hash` char(64) NOT NULL,
  `hash` char(64) NOT NULL,
  `created_at` varchar(30) NOT NULL
) ;

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(150) NOT NULL,
  `email` varchar(190) NOT NULL,
  `phone` varchar(20) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `reset_hash` char(64) DEFAULT NULL,
  `reset_expires` bigint(20) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Indexes for dumped tables
--

--
-- Indexes for table `cycles`
--
ALTER TABLE `cycles`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_cycle_number` (`group_id`,`number`);

--
-- Indexes for table `feedback`
--
ALTER TABLE `feedback`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_feedback_group` (`group_id`,`id`),
  ADD KEY `fk_fb_user` (`user_id`);

--
-- Indexes for table `groups`
--
ALTER TABLE `groups`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_groups_join_code` (`join_code`);

--
-- Indexes for table `loans`
--
ALTER TABLE `loans`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_loans_group_user` (`group_id`,`user_id`,`status`),
  ADD KEY `fk_loan_cycle` (`cycle_id`),
  ADD KEY `fk_loan_user` (`user_id`),
  ADD KEY `fk_loan_decider` (`decided_by`);

--
-- Indexes for table `loan_repayments`
--
ALTER TABLE `loan_repayments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_repay_payment` (`payment_id`),
  ADD UNIQUE KEY `uq_repay_tx` (`transaction_id`),
  ADD KEY `idx_repay_loan` (`loan_id`),
  ADD KEY `fk_repay_group` (`group_id`),
  ADD KEY `fk_repay_cycle` (`cycle_id`),
  ADD KEY `fk_repay_user` (`user_id`);

--
-- Indexes for table `loan_status_history`
--
ALTER TABLE `loan_status_history`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_lsh_loan` (`loan_id`,`changed_at`),
  ADD KEY `fk_lsh_user` (`changed_by`),
  ADD KEY `fk_lsh_payment` (`payment_id`);

--
-- Indexes for table `memberships`
--
ALTER TABLE `memberships`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_membership` (`group_id`,`user_id`),
  ADD KEY `fk_mem_user` (`user_id`);

--
-- Indexes for table `membership_role_changes`
--
ALTER TABLE `membership_role_changes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_mrc_member` (`group_id`,`user_id`),
  ADD KEY `fk_mrc_membership` (`membership_id`),
  ADD KEY `fk_mrc_user` (`user_id`),
  ADD KEY `fk_mrc_actor` (`changed_by`);

--
-- Indexes for table `momo_callbacks`
--
ALTER TABLE `momo_callbacks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_cb_reference` (`reference`),
  ADD KEY `fk_cb_payment` (`payment_id`);

--
-- Indexes for table `payments`
--
ALTER TABLE `payments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_pay_reference` (`reference`),
  ADD KEY `idx_pay_pending` (`group_id`,`direction`,`status`),
  ADD KEY `fk_pay_cycle` (`cycle_id`),
  ADD KEY `fk_pay_user` (`user_id`),
  ADD KEY `fk_pay_actor` (`actor_id`),
  ADD KEY `fk_pay_loan` (`loan_id`);

--
-- Indexes for table `payment_status_checks`
--
ALTER TABLE `payment_status_checks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_psc_payment` (`payment_id`,`checked_at`);

--
-- Indexes for table `shareouts`
--
ALTER TABLE `shareouts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_shareout_cycle` (`cycle_id`),
  ADD KEY `fk_so_group` (`group_id`),
  ADD KEY `fk_so_admin` (`started_by`);

--
-- Indexes for table `shareout_payouts`
--
ALTER TABLE `shareout_payouts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_payout_member` (`cycle_id`,`user_id`),
  ADD KEY `fk_po_group` (`group_id`),
  ADD KEY `fk_po_user` (`user_id`),
  ADD KEY `fk_po_payment` (`payment_id`);

--
-- Indexes for table `transactions`
--
ALTER TABLE `transactions`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_tx_reference` (`reference`),
  ADD KEY `idx_tx_group` (`group_id`,`id`),
  ADD KEY `idx_tx_member_cycle` (`group_id`,`cycle_id`,`user_id`),
  ADD KEY `fk_tx_cycle` (`cycle_id`),
  ADD KEY `fk_tx_user` (`user_id`),
  ADD KEY `fk_tx_loan` (`loan_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_users_email` (`email`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `cycles`
--
ALTER TABLE `cycles`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `feedback`
--
ALTER TABLE `feedback`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `groups`
--
ALTER TABLE `groups`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `loans`
--
ALTER TABLE `loans`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `loan_repayments`
--
ALTER TABLE `loan_repayments`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `loan_status_history`
--
ALTER TABLE `loan_status_history`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `memberships`
--
ALTER TABLE `memberships`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `membership_role_changes`
--
ALTER TABLE `membership_role_changes`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `momo_callbacks`
--
ALTER TABLE `momo_callbacks`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `payments`
--
ALTER TABLE `payments`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `payment_status_checks`
--
ALTER TABLE `payment_status_checks`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `shareouts`
--
ALTER TABLE `shareouts`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `shareout_payouts`
--
ALTER TABLE `shareout_payouts`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `transactions`
--
ALTER TABLE `transactions`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `cycles`
--
ALTER TABLE `cycles`
  ADD CONSTRAINT `fk_cycle_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`);

--
-- Constraints for table `feedback`
--
ALTER TABLE `feedback`
  ADD CONSTRAINT `fk_fb_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_fb_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `loans`
--
ALTER TABLE `loans`
  ADD CONSTRAINT `fk_loan_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_loan_decider` FOREIGN KEY (`decided_by`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `fk_loan_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_loan_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `loan_repayments`
--
ALTER TABLE `loan_repayments`
  ADD CONSTRAINT `fk_repay_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_repay_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_repay_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`),
  ADD CONSTRAINT `fk_repay_pay` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`),
  ADD CONSTRAINT `fk_repay_tx` FOREIGN KEY (`transaction_id`) REFERENCES `transactions` (`id`),
  ADD CONSTRAINT `fk_repay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `loan_status_history`
--
ALTER TABLE `loan_status_history`
  ADD CONSTRAINT `fk_lsh_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`),
  ADD CONSTRAINT `fk_lsh_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`),
  ADD CONSTRAINT `fk_lsh_user` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`);

--
-- Constraints for table `memberships`
--
ALTER TABLE `memberships`
  ADD CONSTRAINT `fk_mem_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_mem_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `membership_role_changes`
--
ALTER TABLE `membership_role_changes`
  ADD CONSTRAINT `fk_mrc_actor` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `fk_mrc_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_mrc_membership` FOREIGN KEY (`membership_id`) REFERENCES `memberships` (`id`),
  ADD CONSTRAINT `fk_mrc_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `momo_callbacks`
--
ALTER TABLE `momo_callbacks`
  ADD CONSTRAINT `fk_cb_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`);

--
-- Constraints for table `payments`
--
ALTER TABLE `payments`
  ADD CONSTRAINT `fk_pay_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `fk_pay_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_pay_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_pay_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`),
  ADD CONSTRAINT `fk_pay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `payment_status_checks`
--
ALTER TABLE `payment_status_checks`
  ADD CONSTRAINT `fk_psc_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`);

--
-- Constraints for table `shareouts`
--
ALTER TABLE `shareouts`
  ADD CONSTRAINT `fk_so_admin` FOREIGN KEY (`started_by`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `fk_so_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_so_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`);

--
-- Constraints for table `shareout_payouts`
--
ALTER TABLE `shareout_payouts`
  ADD CONSTRAINT `fk_po_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_po_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_po_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`),
  ADD CONSTRAINT `fk_po_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);

--
-- Constraints for table `transactions`
--
ALTER TABLE `transactions`
  ADD CONSTRAINT `fk_tx_cycle` FOREIGN KEY (`cycle_id`) REFERENCES `cycles` (`id`),
  ADD CONSTRAINT `fk_tx_group` FOREIGN KEY (`group_id`) REFERENCES `groups` (`id`),
  ADD CONSTRAINT `fk_tx_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`),
  ADD CONSTRAINT `fk_tx_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`);
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
